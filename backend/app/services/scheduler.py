"""APScheduler-driven monitoring loop.

Every active company gets its own independent job on its own interval — this
is a true multi-gateway monitor, not a single-tenant one. Each cycle: probe
that company's gateway -> persist a MonitoringLog -> evaluate incidents ->
broadcast the live payload over WebSocket. One company (the "primary",
the oldest active row) additionally broadcasts the legacy single-company
"status" shape so the Dashboard/Incidents/Reports pages — which only ever
show one network — keep working unchanged.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import Any, Dict, Optional

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import func

from app.database import SessionLocal
from app.models import Company, Incident, MonitoringLog, utcnow
from app.services import incidents as incident_service
from app.services.monitor import run_probe
from app.services.ws_manager import manager

log = logging.getLogger("networkguard.scheduler")

JOB_PREFIX = "monitor-"
scheduler = AsyncIOScheduler(timezone="UTC")

_cycle_counters: Dict[int, int] = {}


def _job_id(company_id: int) -> str:
    return f"{JOB_PREFIX}{company_id}"


def _serialize_company(company: Company) -> Dict[str, Any]:
    return {
        "id": company.id,
        "company_name": company.company_name,
        "branch_name": company.branch_name,
        "city": company.city,
        "gateway_ip": company.gateway_ip,
        "router_ip": company.router_ip,
        "isp_name": company.isp_name,
        "admin_email": company.admin_email,
        "monitoring_interval": company.monitoring_interval,
        "latency_threshold": company.latency_threshold,
        "packet_loss_threshold": company.packet_loss_threshold,
        "speed_threshold": company.speed_threshold,
    }


def compute_stats(db, company_id: int) -> Dict[str, Any]:
    """Aggregate lifetime statistics shown on the dashboard."""
    total = db.query(func.count(MonitoringLog.id)).filter(
        MonitoringLog.company_id == company_id
    ).scalar() or 0
    successful = db.query(func.count(MonitoringLog.id)).filter(
        MonitoringLog.company_id == company_id, MonitoringLog.status == "online"
    ).scalar() or 0
    failed = db.query(func.count(MonitoringLog.id)).filter(
        MonitoringLog.company_id == company_id, MonitoringLog.status == "offline"
    ).scalar() or 0
    avg_ping = db.query(func.avg(MonitoringLog.latency)).filter(
        MonitoringLog.company_id == company_id, MonitoringLog.latency.isnot(None)
    ).scalar()
    avg_loss = db.query(func.avg(MonitoringLog.packet_loss)).filter(
        MonitoringLog.company_id == company_id
    ).scalar()

    downtime = db.query(func.sum(Incident.duration_seconds)).filter(
        Incident.company_id == company_id,
        Incident.incident_type == "offline",
        Incident.duration_seconds.isnot(None),
    ).scalar() or 0

    # Add the running duration of any currently-open outage.
    ongoing = (
        db.query(Incident)
        .filter(
            Incident.company_id == company_id,
            Incident.incident_type == "offline",
            Incident.resolved.is_(False),
        )
        .first()
    )
    if ongoing:
        downtime += int((utcnow() - ongoing.start_time).total_seconds())

    uptime_pct = round((successful / total) * 100, 2) if total else 100.0

    return {
        "total_checks": total,
        "successful_checks": successful,
        "failed_checks": failed,
        "average_ping": round(float(avg_ping), 2) if avg_ping is not None else None,
        "average_packet_loss": round(float(avg_loss), 2) if avg_loss is not None else 0.0,
        "total_downtime_seconds": int(downtime),
        "uptime_percentage": uptime_pct,
    }


def compute_uptime_seconds(db, company_id: int) -> int:
    """Seconds since the last resolved/ongoing outage ended (current uptime streak)."""
    last_outage = (
        db.query(Incident)
        .filter(Incident.company_id == company_id, Incident.incident_type == "offline")
        .order_by(Incident.start_time.desc())
        .first()
    )
    if last_outage and not last_outage.resolved:
        return 0
    reference = last_outage.end_time if last_outage and last_outage.end_time else None
    if reference is None:
        first_log = (
            db.query(MonitoringLog)
            .filter(MonitoringLog.company_id == company_id)
            .order_by(MonitoringLog.timestamp.asc())
            .first()
        )
        reference = first_log.timestamp if first_log else utcnow()
    return max(0, int((utcnow() - reference).total_seconds()))


def _primary_company(db) -> Optional[Company]:
    """The one company the single-tenant pages (Dashboard, Incidents…) show."""
    return (
        db.query(Company)
        .filter(Company.is_active.is_(True))
        .order_by(Company.id.asc())
        .first()
    )


async def monitoring_cycle(company_id: Optional[int] = None) -> Optional[Dict[str, Any]]:
    """One full monitoring pass for one company. Safe to call manually."""
    db = SessionLocal()
    try:
        if company_id is None:
            company = _primary_company(db)
        else:
            company = (
                db.query(Company)
                .filter(Company.id == company_id, Company.is_active.is_(True))
                .first()
            )
        if not company:
            return None

        counter = _cycle_counters.get(company.id, 0) + 1
        _cycle_counters[company.id] = counter
        from app.services.settings_store import get_setting

        every_n = int(
            get_setting(db, "monitoring").get("speedtest_every_n_cycles", 10) or 10
        )
        include_speed = counter == 1 or (counter % max(every_n, 1) == 0)

        probe = await run_probe(
            gateway_ip=company.gateway_ip,
            router_ip=company.router_ip,
            latency_threshold=company.latency_threshold,
            packet_loss_threshold=company.packet_loss_threshold,
            speed_threshold=company.speed_threshold,
            include_speed=include_speed,
        )

        # Carry the last known speed forward on cycles that skip the speed test,
        # so the dashboard and threshold checks still have a value to show.
        if not include_speed:
            previous = (
                db.query(MonitoringLog)
                .filter(
                    MonitoringLog.company_id == company.id,
                    MonitoringLog.download_speed.isnot(None),
                )
                .order_by(MonitoringLog.timestamp.desc())
                .first()
            )
            if previous:
                probe.download_speed = previous.download_speed
                probe.upload_speed = previous.upload_speed

        entry = MonitoringLog(
            company_id=company.id,
            latency=probe.latency,
            jitter=probe.jitter,
            packet_loss=probe.packet_loss,
            download_speed=probe.download_speed,
            upload_speed=probe.upload_speed,
            dns_time=probe.dns_time,
            http_time=probe.http_time,
            gateway_reachable=probe.gateway_reachable,
            internet_reachable=probe.internet_reachable,
            status=probe.status,
            detail=probe.detail,
        )
        db.add(entry)
        db.commit()
        db.refresh(entry)

        log.info(
            "Probed gateway_ip=%s for company #%s '%s' -> status=%s latency=%sms loss=%s%%",
            company.gateway_ip, company.id, company.company_name,
            probe.status, probe.latency, probe.packet_loss,
        )

        incident_result = incident_service.process(db, company, probe)

        base = {
            "company": _serialize_company(company),
            "status": probe.status,
            "latency": probe.latency,
            "jitter": probe.jitter,
            "packet_loss": probe.packet_loss,
            "download_speed": probe.download_speed,
            "upload_speed": probe.upload_speed,
            "dns_time": probe.dns_time,
            "http_time": probe.http_time,
            "gateway_reachable": probe.gateway_reachable,
            "internet_reachable": probe.internet_reachable,
            "detail": probe.detail,
            "last_checked": entry.timestamp.isoformat(),
            "uptime_seconds": compute_uptime_seconds(db, company.id),
            "stats": compute_stats(db, company.id),
            "open_incidents": incident_result["open_count"],
            "incident_events": {
                "opened": incident_result["opened"],
                "resolved": incident_result["resolved"],
            },
        }

        # Per-company frame — every row in the Company Setup table listens for this.
        await manager.broadcast({"type": "company_status", "company_id": company.id, **base})

        # Legacy single-company frame, only for the primary network, so the
        # Dashboard / Incidents / Reports pages keep working unchanged.
        primary = _primary_company(db)
        if primary and primary.id == company.id:
            await manager.broadcast({"type": "status", **base})

        return base
    except Exception:  # noqa: BLE001 - a bad cycle must not kill the scheduler
        log.exception("Monitoring cycle failed for company #%s", company_id)
        return None
    finally:
        db.close()


def add_company_job(company: Company) -> None:
    """Start an independent probe timer for one company, if it doesn't have one yet."""
    if scheduler.get_job(_job_id(company.id)):
        return
    scheduler.add_job(
        monitoring_cycle,
        trigger="interval",
        seconds=company.monitoring_interval,
        id=_job_id(company.id),
        args=[company.id],
        max_instances=1,
        coalesce=True,
        misfire_grace_time=30,
        next_run_time=datetime.utcnow() + timedelta(seconds=2),
    )
    log.info(
        "Monitoring job added for company #%s '%s' (interval=%ss)",
        company.id, company.company_name, company.monitoring_interval,
    )


def reschedule_company_job(company: Company) -> None:
    """Apply an interval change, or (re)create the job if it's missing."""
    job = scheduler.get_job(_job_id(company.id))
    if job:
        job.reschedule(trigger="interval", seconds=company.monitoring_interval)
    else:
        add_company_job(company)


def remove_company_job(company_id: int) -> None:
    job = scheduler.get_job(_job_id(company_id))
    if job:
        job.remove()
    _cycle_counters.pop(company_id, None)


def start_scheduler() -> None:
    db = SessionLocal()
    try:
        companies = db.query(Company).filter(Company.is_active.is_(True)).all()
        for company in companies:
            add_company_job(company)
        count = len(companies)
    finally:
        db.close()

    if not scheduler.running:
        scheduler.start()
    log.info("Monitoring scheduler started for %s compan%s", count, "y" if count == 1 else "ies")


def shutdown_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
