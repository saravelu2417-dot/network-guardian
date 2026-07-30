"""Report aggregation and PDF / Excel / CSV export."""

from __future__ import annotations

import csv
import io
import os
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Company, Incident, MonitoringLog, Report, utcnow


def resolve_period(
    report_type: str,
    start: Optional[datetime] = None,
    end: Optional[datetime] = None,
) -> Tuple[datetime, datetime]:
    now = utcnow()
    if report_type == "custom" and start and end:
        return start, end
    if report_type == "weekly":
        return now - timedelta(days=7), now
    if report_type == "monthly":
        return now - timedelta(days=30), now
    return now - timedelta(days=1), now


def build_summary(
    db: Session, company: Company, period_start: datetime, period_end: datetime
) -> Dict[str, Any]:
    logs: List[MonitoringLog] = (
        db.query(MonitoringLog)
        .filter(
            MonitoringLog.company_id == company.id,
            MonitoringLog.timestamp >= period_start,
            MonitoringLog.timestamp <= period_end,
        )
        .order_by(MonitoringLog.timestamp.asc())
        .all()
    )

    total = len(logs)
    successful = sum(1 for entry in logs if entry.status == "online")
    failed = sum(1 for entry in logs if entry.status == "offline")

    latencies = [entry.latency for entry in logs if entry.latency is not None]
    losses = [entry.packet_loss for entry in logs if entry.packet_loss is not None]
    downloads = [entry.download_speed for entry in logs if entry.download_speed]
    uploads = [entry.upload_speed for entry in logs if entry.upload_speed]

    incident_rows: List[Incident] = (
        db.query(Incident)
        .filter(
            Incident.company_id == company.id,
            Incident.start_time >= period_start,
            Incident.start_time <= period_end,
        )
        .order_by(Incident.start_time.asc())
        .all()
    )

    outages = [i for i in incident_rows if i.incident_type == "offline"]
    durations = [i.duration_seconds or 0 for i in outages]
    for outage in outages:
        if not outage.resolved:
            durations.append(int((utcnow() - outage.start_time).total_seconds()))

    by_type: Dict[str, int] = {}
    for incident in incident_rows:
        by_type[incident.incident_type] = by_type.get(incident.incident_type, 0) + 1

    # Downsample the series so charts stay readable over long periods.
    step = max(1, total // 200) if total else 1
    series = [
        {
            "timestamp": entry.timestamp.isoformat(),
            "latency": entry.latency,
            "packet_loss": entry.packet_loss,
            "download_speed": entry.download_speed,
            "upload_speed": entry.upload_speed,
            "status": entry.status,
        }
        for entry in logs[::step]
    ]

    return {
        "period_start": period_start,
        "period_end": period_end,
        "total_checks": total,
        "successful_checks": successful,
        "failed_checks": failed,
        "avg_latency": round(sum(latencies) / len(latencies), 2) if latencies else 0.0,
        "avg_packet_loss": round(sum(losses) / len(losses), 2) if losses else 0.0,
        "avg_download": round(sum(downloads) / len(downloads), 2) if downloads else 0.0,
        "avg_upload": round(sum(uploads) / len(uploads), 2) if uploads else 0.0,
        "uptime_percentage": round((successful / total) * 100, 2) if total else 100.0,
        "total_downtime_seconds": int(sum(durations)),
        "longest_downtime_seconds": int(max(durations)) if durations else 0,
        "incident_count": len(incident_rows),
        "incidents_by_type": by_type,
        "series": series,
        "_incidents": incident_rows,
    }


def _fmt_duration(seconds: int) -> str:
    m, s = divmod(int(seconds), 60)
    h, m = divmod(m, 60)
    return f"{h}h {m}m {s}s"


def _summary_rows(company: Company, summary: Dict[str, Any]) -> List[Tuple[str, str]]:
    return [
        ("Company", company.company_name),
        ("Branch", company.branch_name or "-"),
        ("Gateway IP", company.gateway_ip),
        ("ISP", company.isp_name or "-"),
        ("Period Start", summary["period_start"].strftime("%d %b %Y %H:%M UTC")),
        ("Period End", summary["period_end"].strftime("%d %b %Y %H:%M UTC")),
        ("Total Checks", str(summary["total_checks"])),
        ("Successful Checks", str(summary["successful_checks"])),
        ("Failed Checks", str(summary["failed_checks"])),
        ("Uptime Percentage", f"{summary['uptime_percentage']} %"),
        ("Average Latency", f"{summary['avg_latency']} ms"),
        ("Average Packet Loss", f"{summary['avg_packet_loss']} %"),
        ("Average Download", f"{summary['avg_download']} Mbps"),
        ("Average Upload", f"{summary['avg_upload']} Mbps"),
        ("Total Downtime", _fmt_duration(summary["total_downtime_seconds"])),
        ("Longest Downtime", _fmt_duration(summary["longest_downtime_seconds"])),
        ("Total Incidents", str(summary["incident_count"])),
    ]


# --- CSV --------------------------------------------------------------------


def export_csv(company: Company, summary: Dict[str, Any]) -> bytes:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Network Guardian - Connectivity Report"])
    writer.writerow([])
    writer.writerow(["Metric", "Value"])
    for label, value in _summary_rows(company, summary):
        writer.writerow([label, value])

    writer.writerow([])
    writer.writerow(["Incidents"])
    writer.writerow(["ID", "Type", "Severity", "Start", "End", "Duration (s)", "Resolved"])
    for incident in summary.get("_incidents", []):
        writer.writerow(
            [
                incident.id,
                incident.incident_type,
                incident.severity,
                incident.start_time.strftime("%Y-%m-%d %H:%M:%S"),
                incident.end_time.strftime("%Y-%m-%d %H:%M:%S") if incident.end_time else "",
                incident.duration_seconds or "",
                "Yes" if incident.resolved else "No",
            ]
        )

    writer.writerow([])
    writer.writerow(["Monitoring Samples"])
    writer.writerow(
        ["Timestamp", "Status", "Latency (ms)", "Packet Loss (%)", "Down (Mbps)", "Up (Mbps)"]
    )
    for point in summary["series"]:
        writer.writerow(
            [
                point["timestamp"],
                point["status"],
                point["latency"],
                point["packet_loss"],
                point["download_speed"],
                point["upload_speed"],
            ]
        )
    return buffer.getvalue().encode("utf-8")


# --- Excel ------------------------------------------------------------------


def export_excel(company: Company, summary: Dict[str, Any]) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = Workbook()
    header_fill = PatternFill("solid", fgColor="4F46E5")
    header_font = Font(color="FFFFFF", bold=True, size=11)

    ws = wb.active
    ws.title = "Summary"
    ws.append(["Network Guardian - Connectivity Report"])
    ws["A1"].font = Font(bold=True, size=14, color="4F46E5")
    ws.append([])
    ws.append(["Metric", "Value"])
    for cell in ws[3]:
        cell.fill = header_fill
        cell.font = header_font
    for label, value in _summary_rows(company, summary):
        ws.append([label, value])
    ws.column_dimensions["A"].width = 28
    ws.column_dimensions["B"].width = 42

    ws2 = wb.create_sheet("Incidents")
    ws2.append(["ID", "Type", "Severity", "Start", "End", "Duration (s)", "Resolved"])
    for cell in ws2[1]:
        cell.fill = header_fill
        cell.font = header_font
    for incident in summary.get("_incidents", []):
        ws2.append(
            [
                incident.id,
                incident.incident_type,
                incident.severity,
                incident.start_time.strftime("%Y-%m-%d %H:%M:%S"),
                incident.end_time.strftime("%Y-%m-%d %H:%M:%S") if incident.end_time else "",
                incident.duration_seconds or "",
                "Yes" if incident.resolved else "No",
            ]
        )
    for column in "ABCDEFG":
        ws2.column_dimensions[column].width = 20

    ws3 = wb.create_sheet("Samples")
    ws3.append(
        ["Timestamp", "Status", "Latency (ms)", "Packet Loss (%)", "Down (Mbps)", "Up (Mbps)"]
    )
    for cell in ws3[1]:
        cell.fill = header_fill
        cell.font = header_font
    for point in summary["series"]:
        ws3.append(
            [
                point["timestamp"],
                point["status"],
                point["latency"],
                point["packet_loss"],
                point["download_speed"],
                point["upload_speed"],
            ]
        )
    for column in "ABCDEF":
        ws3.column_dimensions[column].width = 22
        ws3[f"{column}1"].alignment = Alignment(horizontal="center")

    stream = io.BytesIO()
    wb.save(stream)
    return stream.getvalue()


# --- PDF --------------------------------------------------------------------


def export_pdf(company: Company, summary: Dict[str, Any], report_type: str) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import (
        Paragraph,
        SimpleDocTemplate,
        Spacer,
        Table,
        TableStyle,
    )

    stream = io.BytesIO()
    doc = SimpleDocTemplate(
        stream,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Network Guardian {report_type.title()} Report",
    )
    styles = getSampleStyleSheet()
    brand = colors.HexColor("#4F46E5")
    title_style = ParagraphStyle(
        "TitleX", parent=styles["Title"], textColor=brand, fontSize=20, spaceAfter=2
    )
    sub_style = ParagraphStyle(
        "SubX", parent=styles["Normal"], textColor=colors.HexColor("#64748B"), fontSize=9.5
    )
    section_style = ParagraphStyle(
        "SectionX",
        parent=styles["Heading2"],
        textColor=colors.HexColor("#0F172A"),
        fontSize=13,
        spaceBefore=14,
        spaceAfter=6,
    )

    story: List[Any] = [
        Paragraph("Network Guardian", title_style),
        Paragraph(
            f"{report_type.title()} Connectivity Report &nbsp;·&nbsp; generated "
            f"{utcnow().strftime('%d %b %Y %H:%M UTC')}",
            sub_style,
        ),
        Spacer(1, 12),
    ]

    def styled_table(data, col_widths):
        table = Table(data, colWidths=col_widths, repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), brand),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#E2E8F0")),
                    ("LEFTPADDING", (0, 0), (-1, -1), 7),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        return table

    story.append(Paragraph("Summary", section_style))
    story.append(
        styled_table(
            [["Metric", "Value"]] + [[k, v] for k, v in _summary_rows(company, summary)],
            [70 * mm, 100 * mm],
        )
    )

    story.append(Paragraph("Incident Log", section_style))
    incident_rows = summary.get("_incidents", [])
    if incident_rows:
        data = [["ID", "Type", "Severity", "Start", "Duration", "Resolved"]]
        for incident in incident_rows[:80]:
            data.append(
                [
                    str(incident.id),
                    incident.incident_type.replace("_", " ").title(),
                    incident.severity.title(),
                    incident.start_time.strftime("%d-%m %H:%M"),
                    _fmt_duration(incident.duration_seconds or 0),
                    "Yes" if incident.resolved else "No",
                ]
            )
        story.append(styled_table(data, [14 * mm, 38 * mm, 24 * mm, 30 * mm, 34 * mm, 24 * mm]))
    else:
        story.append(
            Paragraph("No incidents recorded during this period. ✅", styles["Normal"])
        )

    story.append(Paragraph("Recent Monitoring Samples", section_style))
    data = [["Timestamp", "Status", "Latency", "Loss", "Down", "Up"]]
    for point in summary["series"][-40:]:
        data.append(
            [
                point["timestamp"][:19].replace("T", " "),
                point["status"].title(),
                f"{point['latency']:.1f} ms" if point["latency"] is not None else "-",
                f"{point['packet_loss']:.0f} %" if point["packet_loss"] is not None else "-",
                f"{point['download_speed']:.1f}" if point["download_speed"] else "-",
                f"{point['upload_speed']:.1f}" if point["upload_speed"] else "-",
            ]
        )
    story.append(styled_table(data, [42 * mm, 22 * mm, 26 * mm, 20 * mm, 24 * mm, 20 * mm]))

    doc.build(story)
    return stream.getvalue()


def export_recent_pdf(rows: List[Dict[str, Any]]) -> bytes:
    """Minimal PDF for the simplified Reports page: Company / Gateway / Status / Date / Time."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    stream = io.BytesIO()
    doc = SimpleDocTemplate(
        stream,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title="Network Guardian Report",
    )
    styles = getSampleStyleSheet()
    brand = colors.HexColor("#4F46E5")
    title_style = ParagraphStyle("TitleX", parent=styles["Title"], textColor=brand, fontSize=20, spaceAfter=2)
    sub_style = ParagraphStyle(
        "SubX", parent=styles["Normal"], textColor=colors.HexColor("#64748B"), fontSize=9.5
    )

    story: List[Any] = [
        Paragraph("Network Guardian", title_style),
        Paragraph(
            f"Monitoring Report &nbsp;·&nbsp; generated {utcnow().strftime('%d %b %Y %H:%M UTC')}",
            sub_style,
        ),
        Spacer(1, 14),
    ]

    STATUS_LABEL = {"online": "Online", "slow": "Degraded", "offline": "Offline"}
    data = [["Company Name", "Gateway IP", "Status", "Date", "Time"]]
    for row in rows:
        ts = row["timestamp"]
        data.append(
            [
                row["company_name"],
                row["gateway_ip"],
                STATUS_LABEL.get(row["status"], row["status"].title()),
                ts.strftime("%d-%m-%Y"),
                ts.strftime("%I:%M %p"),
            ]
        )

    table = Table(data, colWidths=[46 * mm, 34 * mm, 26 * mm, 28 * mm, 24 * mm], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), brand),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#E2E8F0")),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(table)

    if not rows:
        story.append(Spacer(1, 10))
        story.append(Paragraph("No monitoring records yet.", styles["Normal"]))

    doc.build(story)
    return stream.getvalue()


# --- Persistence ------------------------------------------------------------

EXT = {"pdf": "pdf", "excel": "xlsx", "csv": "csv"}
MIME = {
    "pdf": "application/pdf",
    "excel": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "csv": "text/csv",
}


def generate_and_store(
    db: Session,
    company: Company,
    report_type: str,
    file_format: str,
    start: Optional[datetime],
    end: Optional[datetime],
    generated_by: Optional[str] = None,
) -> Tuple[Report, bytes]:
    period_start, period_end = resolve_period(report_type, start, end)
    summary = build_summary(db, company, period_start, period_end)

    if file_format == "csv":
        content = export_csv(company, summary)
    elif file_format == "excel":
        content = export_excel(company, summary)
    else:
        content = export_pdf(company, summary, report_type)

    os.makedirs(settings.REPORTS_DIR, exist_ok=True)
    stamp = utcnow().strftime("%Y%m%d-%H%M%S")
    filename = f"network-guardian-{report_type}-{stamp}.{EXT[file_format]}"
    path = os.path.join(settings.REPORTS_DIR, filename)
    with open(path, "wb") as handle:
        handle.write(content)

    record = Report(
        report_type=report_type,
        file_format=file_format,
        period_start=period_start,
        period_end=period_end,
        file_path=path,
        generated_by=generated_by,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record, content
