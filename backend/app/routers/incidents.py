"""Incident CRUD and filtering."""

from datetime import timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user, require_admin, write_audit
from app.models import Company, Incident, Notification, User, utcnow
from app.schemas import IncidentCreate, IncidentOut, IncidentUpdate

router = APIRouter(prefix="/api/incidents", tags=["Incidents"])


@router.get("", response_model=List[IncidentOut], summary="List incidents with filters")
def list_incidents(
    incident_type: Optional[str] = None,
    severity: Optional[str] = None,
    resolved: Optional[bool] = None,
    days: int = Query(30, ge=1, le=365),
    search: Optional[str] = None,
    limit: int = Query(200, ge=1, le=2000),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    query = db.query(Incident).filter(Incident.start_time >= utcnow() - timedelta(days=days))
    if incident_type:
        query = query.filter(Incident.incident_type == incident_type)
    if severity:
        query = query.filter(Incident.severity == severity)
    if resolved is not None:
        query = query.filter(Incident.resolved.is_(resolved))
    if search:
        pattern = f"%{search}%"
        query = query.filter(Incident.message.ilike(pattern))
    return query.order_by(Incident.start_time.desc()).limit(limit).all()


@router.get("/summary", summary="Incident counts grouped by type and severity")
def summary(
    days: int = Query(7, ge=1, le=365),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.query(Incident).filter(Incident.start_time >= utcnow() - timedelta(days=days)).all()
    by_type: dict = {}
    by_severity: dict = {}
    for incident in rows:
        by_type[incident.incident_type] = by_type.get(incident.incident_type, 0) + 1
        by_severity[incident.severity] = by_severity.get(incident.severity, 0) + 1
    return {
        "total": len(rows),
        "open": sum(1 for i in rows if not i.resolved),
        "by_type": by_type,
        "by_severity": by_severity,
    }


@router.post("", response_model=IncidentOut, status_code=201, summary="Create a manual incident")
def create_incident(
    payload: IncidentCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    company = db.query(Company).filter(Company.is_active.is_(True)).first()
    if not company:
        raise HTTPException(status_code=400, detail="No company configured")

    incident = Incident(
        company_id=company.id,
        incident_type=payload.incident_type,
        severity=payload.severity,
        message=payload.message,
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)
    write_audit(db, "incident_created", payload.incident_type, user.email, request)
    return incident


@router.put("/{incident_id}", response_model=IncidentOut, summary="Update / resolve an incident")
def update_incident(
    incident_id: int,
    payload: IncidentUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")

    if payload.resolved is not None and payload.resolved and not incident.resolved:
        incident.resolved = True
        incident.end_time = utcnow()
        incident.duration_seconds = int(
            (incident.end_time - incident.start_time).total_seconds()
        )
    elif payload.resolved is False:
        incident.resolved = False
        incident.end_time = None
        incident.duration_seconds = None

    if payload.severity:
        incident.severity = payload.severity
    if payload.message is not None:
        incident.message = payload.message

    db.commit()
    db.refresh(incident)
    write_audit(db, "incident_updated", str(incident_id), user.email, request)
    return incident


@router.delete("/{incident_id}", summary="Delete an incident")
def delete_incident(
    incident_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    db.query(Notification).filter(Notification.incident_id == incident_id).update(
        {"incident_id": None}, synchronize_session=False
    )
    db.delete(incident)
    db.commit()
    write_audit(db, "incident_deleted", str(incident_id), user.email, request)
    return {"message": "Incident deleted"}
