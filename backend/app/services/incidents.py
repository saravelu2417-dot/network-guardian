"""Incident lifecycle: open on threshold breach, resolve on recovery, alert on both."""

from __future__ import annotations

import logging
from typing import Dict, List

from sqlalchemy.orm import Session

from app.models import Company, Incident, utcnow
from app.services import email_service
from app.services.monitor import ProbeResult
from app.services.settings_store import get_setting

log = logging.getLogger("networkguard.incidents")

SEVERITY_BY_TYPE: Dict[str, str] = {
    "offline": "critical",
    "packet_loss": "warning",
    "high_latency": "warning",
    "slow_speed": "warning",
    "dns_failure": "warning",
}


def detect_conditions(company: Company, probe: ProbeResult) -> List[Dict[str, object]]:
    """Map a probe result onto the set of currently-breached conditions."""
    conditions: List[Dict[str, object]] = []

    if probe.status == "offline":
        conditions.append(
            {
                "type": "offline",
                "message": (
                    f"Internet connection to gateway {company.gateway_ip} is DOWN. "
                    f"{probe.detail}"
                ),
            }
        )
        # When fully offline the sub-metrics are meaningless — don't spam extra alerts.
        return conditions

    if probe.packet_loss >= company.packet_loss_threshold:
        conditions.append(
            {
                "type": "packet_loss",
                "message": (
                    f"Packet loss is {probe.packet_loss}%, at or above the configured "
                    f"threshold of {company.packet_loss_threshold}%."
                ),
            }
        )

    if probe.latency is not None and probe.latency > company.latency_threshold:
        conditions.append(
            {
                "type": "high_latency",
                "message": (
                    f"Latency to {company.gateway_ip} is {probe.latency} ms, above the "
                    f"configured threshold of {company.latency_threshold} ms."
                ),
            }
        )

    if (
        probe.download_speed is not None
        and company.speed_threshold > 0
        and probe.download_speed < company.speed_threshold
    ):
        conditions.append(
            {
                "type": "slow_speed",
                "message": (
                    f"Download speed is {probe.download_speed} Mbps, below the configured "
                    f"threshold of {company.speed_threshold} Mbps."
                ),
            }
        )

    if probe.dns_time is None:
        conditions.append(
            {"type": "dns_failure", "message": "DNS resolution failed for the test host."}
        )

    return conditions


def _metrics(probe: ProbeResult) -> Dict[str, object]:
    return {
        "latency": probe.latency,
        "packet_loss": probe.packet_loss,
        "download_speed": probe.download_speed,
        "upload_speed": probe.upload_speed,
    }


def _alerts_enabled(db: Session) -> Dict[str, object]:
    return get_setting(db, "notifications")


def process(db: Session, company: Company, probe: ProbeResult) -> Dict[str, object]:
    """Open/resolve incidents for this cycle and dispatch the matching emails."""
    notif_cfg = _alerts_enabled(db)
    email_enabled = bool(notif_cfg.get("email_alerts", True))
    alert_on_restore = bool(notif_cfg.get("alert_on_restore", True))

    conditions = {c["type"]: c["message"] for c in detect_conditions(company, probe)}
    active_types = set(conditions)

    open_incidents = (
        db.query(Incident)
        .filter(Incident.company_id == company.id, Incident.resolved.is_(False))
        .all()
    )
    open_by_type = {inc.incident_type: inc for inc in open_incidents}

    opened: List[Incident] = []
    resolved: List[Incident] = []

    # --- Open new incidents -------------------------------------------------
    for incident_type in active_types:
        if incident_type in open_by_type:
            continue
        incident = Incident(
            company_id=company.id,
            incident_type=incident_type,
            severity=SEVERITY_BY_TYPE.get(incident_type, "warning"),
            message=str(conditions[incident_type]),
            start_time=utcnow(),
            latency=probe.latency,
            packet_loss=probe.packet_loss,
            download_speed=probe.download_speed,
        )
        db.add(incident)
        db.commit()
        db.refresh(incident)
        opened.append(incident)
        log.warning("Incident opened: %s (%s)", incident_type, company.company_name)

        if email_enabled:
            email_service.send_alert(
                db,
                company,
                alert_type=incident_type,
                severity=incident.severity,
                metrics=_metrics(probe),
                message=str(conditions[incident_type]),
                incident=incident,
            )

    # --- Resolve recovered incidents ---------------------------------------
    for incident_type, incident in open_by_type.items():
        if incident_type in active_types:
            continue
        incident.resolved = True
        incident.end_time = utcnow()
        incident.duration_seconds = int(
            (incident.end_time - incident.start_time).total_seconds()
        )
        db.commit()
        db.refresh(incident)
        resolved.append(incident)
        log.info(
            "Incident resolved: %s after %ss", incident_type, incident.duration_seconds
        )

        if email_enabled and alert_on_restore:
            email_service.send_alert(
                db,
                company,
                alert_type="restored",
                severity="info",
                metrics=_metrics(probe),
                message=(
                    f"The previously reported issue "
                    f"({incident_type.replace('_', ' ')}) for "
                    f"{company.company_name} has been resolved. Connectivity is back to normal."
                ),
                incident=incident,
                duration_seconds=incident.duration_seconds,
            )

    return {
        "opened": [i.id for i in opened],
        "resolved": [i.id for i in resolved],
        "open_count": db.query(Incident)
        .filter(Incident.company_id == company.id, Incident.resolved.is_(False))
        .count(),
    }
