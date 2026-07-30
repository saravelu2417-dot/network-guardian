"""Report generation, listing and download."""

import os
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user, require_admin, write_audit
from app.models import Company, MonitoringLog, Report, User
from app.schemas import GenerateReportRequest, RecentMonitoringRow, ReportOut, ReportSummary
from app.services import reports as report_service

router = APIRouter(prefix="/api/reports", tags=["Reports"])


def _company_or_404(db: Session) -> Company:
    company = db.query(Company).filter(Company.is_active.is_(True)).first()
    if not company:
        raise HTTPException(status_code=404, detail="No company configured")
    return company


@router.get("", response_model=List[ReportOut], summary="List generated reports")
def list_reports(
    limit: int = Query(100, ge=1, le=1000),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return db.query(Report).order_by(Report.generated_at.desc()).limit(limit).all()


@router.get(
    "/recent",
    response_model=List[RecentMonitoringRow],
    summary="Latest monitoring records across every company (simplified Reports table)",
)
def recent(
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = (
        db.query(MonitoringLog, Company.company_name, Company.gateway_ip)
        .join(Company, Company.id == MonitoringLog.company_id)
        .order_by(MonitoringLog.timestamp.desc())
        .limit(limit)
        .all()
    )
    return [
        RecentMonitoringRow(
            company_name=company_name,
            gateway_ip=gateway_ip,
            status=log.status,
            timestamp=log.timestamp,
        )
        for log, company_name, gateway_ip in rows
    ]


@router.get("/recent/download", summary="Download the simplified Reports table as a PDF")
def recent_download(
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    import io

    rows = (
        db.query(MonitoringLog, Company.company_name, Company.gateway_ip)
        .join(Company, Company.id == MonitoringLog.company_id)
        .order_by(MonitoringLog.timestamp.desc())
        .limit(limit)
        .all()
    )
    content = report_service.export_recent_pdf(
        [
            {
                "company_name": company_name,
                "gateway_ip": gateway_ip,
                "status": log.status,
                "timestamp": log.timestamp,
            }
            for log, company_name, gateway_ip in rows
        ]
    )
    return StreamingResponse(
        io.BytesIO(content),
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=network-guardian-report.pdf"},
    )


@router.get("/summary", response_model=ReportSummary, summary="Aggregated report data for charts")
def summary(
    report_type: str = Query("daily", pattern="^(daily|weekly|monthly|custom)$"),
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    from datetime import datetime

    company = _company_or_404(db)
    start = datetime.fromisoformat(start_date) if start_date else None
    end = datetime.fromisoformat(end_date) if end_date else None
    period_start, period_end = report_service.resolve_period(report_type, start, end)
    data = report_service.build_summary(db, company, period_start, period_end)
    data.pop("_incidents", None)
    return data


@router.post("/generate", summary="Generate and download a report")
def generate(
    payload: GenerateReportRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    import io

    company = _company_or_404(db)
    record, content = report_service.generate_and_store(
        db,
        company,
        payload.report_type,
        payload.file_format,
        payload.start_date,
        payload.end_date,
        generated_by=user.email,
    )
    write_audit(db, "report_generated", f"{payload.report_type}/{payload.file_format}",
                user.email, request)

    filename = os.path.basename(record.file_path)
    return StreamingResponse(
        io.BytesIO(content),
        media_type=report_service.MIME[payload.file_format],
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "X-Report-Id": str(record.id),
        },
    )


@router.get("/{report_id}/download", summary="Download a previously generated report")
def download(
    report_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    record = db.query(Report).filter(Report.id == report_id).first()
    if not record or not os.path.exists(record.file_path):
        raise HTTPException(status_code=404, detail="Report file not found")
    return FileResponse(
        record.file_path,
        media_type=report_service.MIME.get(record.file_format, "application/octet-stream"),
        filename=os.path.basename(record.file_path),
    )


@router.delete("/{report_id}", summary="Delete a report")
def delete_report(
    report_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    record = db.query(Report).filter(Report.id == report_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Report not found")
    if os.path.exists(record.file_path):
        try:
            os.remove(record.file_path)
        except OSError:
            pass
    db.delete(record)
    db.commit()
    return {"message": "Report deleted"}
