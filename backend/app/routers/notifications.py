"""Notification history, CSV/PDF export and manual/test email sending."""

import csv
import io
from datetime import timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user, require_admin, write_audit
from app.models import Company, Incident, Notification, User, utcnow
from app.schemas import NotificationOut, SendEmailRequest
from app.services import email_service

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


def _query(db: Session, days: int, status: Optional[str], alert_type: Optional[str],
           search: Optional[str]):
    query = db.query(Notification).filter(
        Notification.sent_time >= utcnow() - timedelta(days=days)
    )
    if status:
        query = query.filter(Notification.delivery_status == status)
    if alert_type:
        query = query.filter(Notification.alert_type == alert_type)
    if search:
        pattern = f"%{search}%"
        query = query.filter(
            Notification.recipient_email.ilike(pattern) | Notification.subject.ilike(pattern)
        )
    return query.order_by(Notification.sent_time.desc())


@router.get("", response_model=List[NotificationOut], summary="Notification history")
def list_notifications(
    days: int = Query(30, ge=1, le=365),
    status: Optional[str] = None,
    alert_type: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = Query(300, ge=1, le=5000),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return _query(db, days, status, alert_type, search).limit(limit).all()


@router.get("/export", summary="Export notification history as CSV or PDF")
def export_notifications(
    file_format: str = Query("csv", pattern="^(csv|pdf)$"),
    days: int = Query(30, ge=1, le=365),
    status: Optional[str] = None,
    alert_type: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = _query(db, days, status, alert_type, search).limit(5000).all()
    incident_map = {
        incident.id: incident
        for incident in db.query(Incident)
        .filter(Incident.id.in_([r.incident_id for r in rows if r.incident_id]))
        .all()
    }

    def duration_of(record: Notification) -> str:
        incident = incident_map.get(record.incident_id) if record.incident_id else None
        if incident and incident.duration_seconds:
            m, s = divmod(incident.duration_seconds, 60)
            h, m = divmod(m, 60)
            return f"{h}h {m}m {s}s"
        return "-"

    if file_format == "csv":
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(
            ["Incident ID", "Alert Type", "Severity/Status", "Recipient", "Subject",
             "Email Sent", "Date", "Time", "Duration", "Error"]
        )
        for record in rows:
            incident = incident_map.get(record.incident_id) if record.incident_id else None
            writer.writerow(
                [
                    record.incident_id or "-",
                    record.alert_type,
                    incident.severity if incident else "-",
                    record.recipient_email,
                    record.subject,
                    "Yes" if record.delivery_status == "sent" else "No",
                    record.sent_time.strftime("%Y-%m-%d"),
                    record.sent_time.strftime("%H:%M:%S"),
                    duration_of(record),
                    (record.error or "")[:200],
                ]
            )
        content = buffer.getvalue().encode("utf-8")
        return StreamingResponse(
            io.BytesIO(content),
            media_type="text/csv",
            headers={
                "Content-Disposition": "attachment; filename=notification-history.csv"
            },
        )

    # --- PDF ---------------------------------------------------------------
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    stream = io.BytesIO()
    doc = SimpleDocTemplate(stream, pagesize=landscape(A4), title="Notification History")
    styles = getSampleStyleSheet()
    story = [
        Paragraph(
            "Network Guardian — Notification History",
            ParagraphStyle("T", parent=styles["Title"],
                           textColor=colors.HexColor("#4F46E5"), fontSize=17),
        ),
        Paragraph(
            f"Last {days} days · generated {utcnow().strftime('%d %b %Y %H:%M UTC')}",
            ParagraphStyle("S", parent=styles["Normal"],
                           textColor=colors.HexColor("#64748B"), fontSize=9),
        ),
        Spacer(1, 12),
    ]

    data = [["ID", "Alert Type", "Recipient", "Sent", "Date", "Time", "Duration"]]
    for record in rows[:500]:
        data.append(
            [
                str(record.incident_id or "-"),
                record.alert_type.replace("_", " ").title(),
                record.recipient_email,
                "Yes" if record.delivery_status == "sent" else "No",
                record.sent_time.strftime("%d-%m-%Y"),
                record.sent_time.strftime("%H:%M:%S"),
                duration_of(record),
            ]
        )
    table = Table(data, colWidths=[15 * mm, 45 * mm, 70 * mm, 20 * mm, 28 * mm, 26 * mm, 30 * mm],
                  repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4F46E5")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#E2E8F0")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1),
                 [colors.white, colors.HexColor("#F8FAFC")]),
            ]
        )
    )
    story.append(table)
    doc.build(story)
    return StreamingResponse(
        io.BytesIO(stream.getvalue()),
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=notification-history.pdf"},
    )


@router.post("/send-email", summary="Send a test email through the configured SMTP account")
def send_email(
    payload: SendEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    company = db.query(Company).filter(Company.is_active.is_(True)).first()
    recipient = payload.recipient or (company.admin_email if company else user.email)
    record = email_service.send_test_email(db, recipient, company)
    write_audit(db, "test_email", recipient, user.email, request)

    if record.delivery_status == "failed":
        raise HTTPException(
            status_code=502,
            detail=f"Email delivery failed: {record.error}",
        )
    return {"message": f"Test email sent to {recipient}", "notification_id": record.id}


@router.delete("/{notification_id}", summary="Delete a notification record")
def delete_notification(
    notification_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    record = db.query(Notification).filter(Notification.id == notification_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Notification not found")
    db.delete(record)
    db.commit()
    return {"message": "Notification deleted"}
