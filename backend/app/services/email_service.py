"""Gmail SMTP alerting with professional HTML templates.

Real SMTP delivery is required: if credentials are missing or the send fails,
the attempt is still recorded in the `notifications` table with
delivery_status='failed' so the failure is visible in Notification History
instead of silently swallowing the alert or crashing the monitoring loop.
"""

from __future__ import annotations

import smtplib
import ssl
from datetime import datetime
from email.message import EmailMessage
from email.utils import formataddr
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.config import settings
from app.models import Company, Incident, Notification

# --- Severity presentation --------------------------------------------------

SEVERITY_STYLES: Dict[str, Dict[str, str]] = {
    "critical": {"color": "#ef4444", "label": "CRITICAL", "emoji": "🔴"},
    "warning": {"color": "#f59e0b", "label": "WARNING", "emoji": "🟡"},
    "info": {"color": "#22c55e", "label": "RESOLVED", "emoji": "🟢"},
}

ALERT_TITLES: Dict[str, str] = {
    "offline": "Internet Connection DOWN",
    "high_latency": "High Latency Detected",
    "packet_loss": "Packet Loss Detected",
    "slow_speed": "Internet Speed Below Threshold",
    "dns_failure": "DNS Resolution Failure",
    "restored": "Internet Connection RESTORED",
    "test": "Test Notification",
}


def get_smtp_config(db: Optional[Session] = None) -> Dict[str, object]:
    """SMTP settings from the DB override the environment values."""
    cfg = {
        "host": settings.SMTP_HOST,
        "port": settings.SMTP_PORT,
        "user": settings.SMTP_USER,
        "password": settings.SMTP_PASSWORD,
        "from_name": settings.SMTP_FROM_NAME,
        "use_tls": settings.SMTP_USE_TLS,
    }
    if db is not None:
        from app.services.settings_store import get_setting

        stored = get_setting(db, "email", {})
        for key, env_key in (
            ("host", "smtp_host"),
            ("port", "smtp_port"),
            ("user", "smtp_user"),
            ("password", "smtp_password"),
            ("from_name", "from_name"),
        ):
            value = stored.get(env_key)
            if value not in (None, ""):
                cfg[key] = value
        if "smtp_port" in stored and stored["smtp_port"]:
            try:
                cfg["port"] = int(stored["smtp_port"])
            except (TypeError, ValueError):
                pass
    return cfg


def _fmt(value, unit: str = "", nd: int = 1) -> str:
    if value is None:
        return "—"
    if isinstance(value, float):
        return f"{value:.{nd}f}{unit}"
    return f"{value}{unit}"


def _duration(seconds: Optional[int]) -> str:
    if not seconds:
        return "Ongoing"
    m, s = divmod(int(seconds), 60)
    h, m = divmod(m, 60)
    if h:
        return f"{h}h {m}m {s}s"
    if m:
        return f"{m}m {s}s"
    return f"{s}s"


def build_alert_html(
    company: Company,
    alert_type: str,
    severity: str,
    metrics: Dict[str, object],
    message: str = "",
    duration_seconds: Optional[int] = None,
    occurred_at: Optional[datetime] = None,
) -> str:
    style = SEVERITY_STYLES.get(severity, SEVERITY_STYLES["warning"])
    title = ALERT_TITLES.get(alert_type, alert_type.replace("_", " ").title())
    when = (occurred_at or datetime.utcnow()).strftime("%d %b %Y, %I:%M:%S %p UTC")

    rows = [
        ("Company", company.company_name),
        ("Branch", company.branch_name or "—"),
        ("Gateway IP", company.gateway_ip),
        ("Router IP", company.router_ip or "—"),
        ("ISP", company.isp_name or "—"),
        ("Incident Type", title),
        ("Status", "RESOLVED" if alert_type == "restored" else "ACTIVE"),
        ("Severity", style["label"]),
        ("Latency", _fmt(metrics.get("latency"), " ms")),
        ("Packet Loss", _fmt(metrics.get("packet_loss"), " %")),
        ("Download Speed", _fmt(metrics.get("download_speed"), " Mbps")),
        ("Upload Speed", _fmt(metrics.get("upload_speed"), " Mbps")),
        ("Duration", _duration(duration_seconds)),
        ("Detected At", when),
    ]

    row_html = "".join(
        f"""
        <tr>
          <td style="padding:11px 18px;border-bottom:1px solid #eef0f5;color:#64748b;
                     font-size:13px;font-weight:500;width:42%;">{label}</td>
          <td style="padding:11px 18px;border-bottom:1px solid #eef0f5;color:#0f172a;
                     font-size:13px;font-weight:600;">{value}</td>
        </tr>"""
        for label, value in rows
    )

    return f"""<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f1f5f9;
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 12px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0"
             style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;
                    box-shadow:0 8px 28px rgba(15,23,42,0.10);">

        <tr><td style="background:linear-gradient(135deg,#4f46e5 0%,#7c3aed 55%,#2563eb 100%);
                       padding:28px 30px;">
          <div style="color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.3px;">
            🛡️ Network Guardian
          </div>
          <div style="color:rgba(255,255,255,0.82);font-size:12px;margin-top:4px;
                      text-transform:uppercase;letter-spacing:1.4px;">
            Internet Connectivity Monitoring
          </div>
        </td></tr>

        <tr><td style="padding:0;">
          <div style="background:{style['color']};padding:16px 30px;color:#ffffff;">
            <div style="font-size:17px;font-weight:700;">
              {style['emoji']} {style['label']} &nbsp;·&nbsp; {title}
            </div>
          </div>
        </td></tr>

        <tr><td style="padding:26px 30px 8px;">
          <p style="margin:0 0 18px;color:#334155;font-size:14px;line-height:1.65;">
            {message or f"An alert was raised for <strong>{company.company_name}</strong>."}
          </p>
          <table width="100%" cellpadding="0" cellspacing="0"
                 style="border:1px solid #eef0f5;border-radius:12px;overflow:hidden;">
            {row_html}
          </table>
        </td></tr>

        <tr><td style="padding:20px 30px 30px;">
          <div style="background:#f8fafc;border-left:4px solid {style['color']};
                      padding:14px 16px;border-radius:8px;color:#475569;font-size:13px;
                      line-height:1.6;">
            <strong style="color:#0f172a;">Recommended action:</strong>
            Verify the gateway <strong>{company.gateway_ip}</strong>, check the physical
            WAN link and confirm service status with
            <strong>{company.isp_name or 'your ISP'}</strong>.
          </div>
        </td></tr>

        <tr><td style="background:#0f172a;padding:18px 30px;text-align:center;">
          <div style="color:#94a3b8;font-size:11.5px;line-height:1.6;">
            Automated alert from Network Guardian · Do not reply to this email<br/>
            {company.company_name}{f" — {company.branch_name}" if company.branch_name else ""}
          </div>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body></html>"""


def _send_smtp(
    cfg: Dict[str, object], recipients: List[str], subject: str, html: str, text: str
) -> None:
    """Raises on failure — callers record the error against the notification row."""
    if not cfg.get("user") or not cfg.get("password"):
        raise RuntimeError(
            "SMTP credentials are not configured. Set SMTP_USER and SMTP_PASSWORD "
            "(Gmail App Password) in the backend .env or under Settings → Email."
        )

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((str(cfg["from_name"]), str(cfg["user"])))
    msg["To"] = ", ".join(recipients)
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")

    context = ssl.create_default_context()
    port = int(cfg["port"])
    if port == 465:
        with smtplib.SMTP_SSL(str(cfg["host"]), port, timeout=20, context=context) as server:
            server.login(str(cfg["user"]), str(cfg["password"]))
            server.send_message(msg)
    else:
        with smtplib.SMTP(str(cfg["host"]), port, timeout=20) as server:
            server.ehlo()
            if cfg.get("use_tls", True):
                server.starttls(context=context)
                server.ehlo()
            server.login(str(cfg["user"]), str(cfg["password"]))
            server.send_message(msg)


def send_alert(
    db: Session,
    company: Company,
    alert_type: str,
    severity: str,
    metrics: Dict[str, object],
    message: str = "",
    incident: Optional[Incident] = None,
    duration_seconds: Optional[int] = None,
    extra_recipients: Optional[List[str]] = None,
) -> List[Notification]:
    """Send an alert and persist one Notification row per recipient."""
    recipients: List[str] = []
    for candidate in [company.admin_email, company.backup_email] + (extra_recipients or []):
        if candidate and candidate not in recipients:
            recipients.append(candidate)

    title = ALERT_TITLES.get(alert_type, alert_type.replace("_", " ").title())
    subject = f"[{SEVERITY_STYLES.get(severity, {}).get('label', 'ALERT')}] {title} — {company.company_name}"
    html = build_alert_html(
        company, alert_type, severity, metrics, message, duration_seconds
    )
    text = (
        f"{title}\nCompany: {company.company_name}\nGateway: {company.gateway_ip}\n"
        f"Latency: {_fmt(metrics.get('latency'), ' ms')}\n"
        f"Packet loss: {_fmt(metrics.get('packet_loss'), ' %')}\n"
        f"Download: {_fmt(metrics.get('download_speed'), ' Mbps')}\n"
        f"Duration: {_duration(duration_seconds)}\n\n{message}"
    )

    cfg = get_smtp_config(db)
    records: List[Notification] = []

    try:
        _send_smtp(cfg, recipients, subject, html, text)
        status, error = "sent", None
    except Exception as exc:  # noqa: BLE001 - alerting must never kill monitoring
        status, error = "failed", str(exc)[:900]

    for recipient in recipients:
        record = Notification(
            incident_id=incident.id if incident else None,
            recipient_email=recipient,
            subject=subject,
            alert_type=alert_type,
            delivery_status=status,
            error=error,
        )
        db.add(record)
        records.append(record)
    db.commit()
    for record in records:
        db.refresh(record)
    return records


def send_test_email(db: Session, recipient: str, company: Optional[Company]) -> Notification:
    cfg = get_smtp_config(db)
    subject = "Network Guardian — SMTP Test Email"
    if company:
        html = build_alert_html(
            company,
            "test",
            "info",
            {"latency": 12.4, "packet_loss": 0.0, "download_speed": 94.2, "upload_speed": 41.8},
            message="Your SMTP configuration is working correctly. "
                    "Real alerts will be delivered to this address.",
        )
    else:
        html = (
            "<div style='font-family:sans-serif;padding:24px'>"
            "<h2>🛡️ Network Guardian</h2>"
            "<p>Your SMTP configuration is working correctly.</p></div>"
        )

    try:
        _send_smtp(cfg, [recipient], subject, html, "Network Guardian SMTP test email.")
        status, error = "sent", None
    except Exception as exc:  # noqa: BLE001
        status, error = "failed", str(exc)[:900]

    record = Notification(
        recipient_email=recipient,
        subject=subject,
        alert_type="test",
        delivery_status=status,
        error=error,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record
