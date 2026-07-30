"""Live status, history and manual probe endpoints."""

from datetime import timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import Company, Incident, MonitoringLog, User, utcnow
from app.schemas import CompanyOut, MonitoringLogOut, StatusResponse
from app.services.monitor import run_probe
from app.services.scheduler import (
    compute_stats,
    compute_uptime_seconds,
    monitoring_cycle,
)

router = APIRouter(prefix="/api/monitoring", tags=["Monitoring"])


def _company_or_404(db: Session) -> Company:
    company = db.query(Company).filter(Company.is_active.is_(True)).order_by(Company.id.asc()).first()
    if not company:
        raise HTTPException(
            status_code=404,
            detail="No company configured yet. Complete Company Setup first.",
        )
    return company


@router.get("/status", response_model=StatusResponse, summary="Current connectivity status")
def status(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    company = db.query(Company).filter(Company.is_active.is_(True)).order_by(Company.id.asc()).first()
    if not company:
        return StatusResponse(
            company=None,
            status="unconfigured",
            latency=None,
            jitter=None,
            packet_loss=0.0,
            download_speed=None,
            upload_speed=None,
            dns_time=None,
            http_time=None,
            gateway_reachable=False,
            internet_reachable=False,
            last_checked=None,
            uptime_seconds=0,
            stats={},
        )

    latest = (
        db.query(MonitoringLog)
        .filter(MonitoringLog.company_id == company.id)
        .order_by(MonitoringLog.timestamp.desc())
        .first()
    )
    open_incidents = (
        db.query(Incident)
        .filter(Incident.company_id == company.id, Incident.resolved.is_(False))
        .count()
    )

    if not latest:
        return StatusResponse(
            company=CompanyOut.model_validate(company),
            status="pending",
            latency=None,
            jitter=None,
            packet_loss=0.0,
            download_speed=None,
            upload_speed=None,
            dns_time=None,
            http_time=None,
            gateway_reachable=False,
            internet_reachable=False,
            last_checked=None,
            uptime_seconds=0,
            detail="Waiting for the first monitoring cycle…",
            stats=compute_stats(db, company.id),
            open_incidents=open_incidents,
        )

    return StatusResponse(
        company=CompanyOut.model_validate(company),
        status=latest.status,
        latency=latest.latency,
        jitter=latest.jitter,
        packet_loss=latest.packet_loss,
        download_speed=latest.download_speed,
        upload_speed=latest.upload_speed,
        dns_time=latest.dns_time,
        http_time=latest.http_time,
        gateway_reachable=latest.gateway_reachable,
        internet_reachable=latest.internet_reachable,
        last_checked=latest.timestamp,
        uptime_seconds=compute_uptime_seconds(db, company.id),
        detail=latest.detail,
        stats=compute_stats(db, company.id),
        open_incidents=open_incidents,
    )


@router.get("/history", response_model=List[MonitoringLogOut], summary="Historical samples")
def history(
    hours: int = Query(6, ge=1, le=720),
    limit: int = Query(500, ge=1, le=5000),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    company = _company_or_404(db)
    since = utcnow() - timedelta(hours=hours)
    rows = (
        db.query(MonitoringLog)
        .filter(MonitoringLog.company_id == company.id, MonitoringLog.timestamp >= since)
        .order_by(MonitoringLog.timestamp.desc())
        .limit(limit)
        .all()
    )
    return list(reversed(rows))


@router.post("/run", summary="Trigger a monitoring cycle immediately")
async def run_now(_: User = Depends(get_current_user)):
    payload = await monitoring_cycle()
    if payload is None:
        raise HTTPException(
            status_code=400,
            detail="No active company configured, or the probe failed. Check the server logs.",
        )
    return payload


@router.get("/ping", summary="Ad-hoc diagnostic probe against any host")
async def ping_host(
    host: str = Query(..., description="IP address or hostname to probe"),
    _: User = Depends(get_current_user),
):
    probe = await run_probe(gateway_ip=host, include_speed=False)
    return {
        "host": host,
        "latency": probe.latency,
        "jitter": probe.jitter,
        "packet_loss": probe.packet_loss,
        "dns_time": probe.dns_time,
        "http_time": probe.http_time,
        "reachable": probe.gateway_reachable,
        "status": probe.status,
        "detail": probe.detail,
    }
