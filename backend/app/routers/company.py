"""Company / network configuration endpoints.

Every company row registered here is monitored concurrently and
independently — this is a multi-gateway NOC, not a single-tenant monitor.
"""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user, require_admin, write_audit
from app.models import Company, Incident, MonitoringLog, Notification, User
from app.schemas import CompanyCreate, CompanyOut, CompanySaveResult, CompanyUpdate, CompanyWithStatus
from app.services.monitor import local_ip, quick_check, resolve_default_gateway
from app.services.scheduler import add_company_job, remove_company_job, reschedule_company_job

router = APIRouter(prefix="/api/company", tags=["Company"])


def _active_company(db: Session) -> Optional[Company]:
    """The one network the single-tenant pages (Dashboard, Incidents…) show."""
    return db.query(Company).filter(Company.is_active.is_(True)).order_by(Company.id.asc()).first()


@router.get("", response_model=Optional[CompanyOut], summary="Get the monitored company")
def get_company(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return _active_company(db)


@router.get("/all", response_model=List[CompanyWithStatus], summary="List all company records with live status")
def list_companies(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    companies = db.query(Company).order_by(Company.id.desc()).all()
    results: List[CompanyWithStatus] = []
    for company in companies:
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
        results.append(
            CompanyWithStatus(
                **CompanyOut.model_validate(company).model_dump(),
                status=latest.status if latest else "pending",
                latency=latest.latency if latest else None,
                packet_loss=latest.packet_loss if latest else None,
                last_checked=latest.timestamp if latest else None,
                open_incidents=open_incidents,
                gateway_reachable=latest.gateway_reachable if latest else None,
            )
        )
    return results


@router.get("/suggest", summary="Suggest gateway details detected on this host")
def suggest(_: User = Depends(get_current_user)):
    return {"gateway_ip": resolve_default_gateway(), "local_ip": local_ip()}


async def _check_reachability(company: Company) -> CompanySaveResult:
    """Fast one-off probe against the saved gateway, so the UI can warn right
    away instead of waiting for the next scheduled monitoring cycle. The
    thorough, authoritative check still happens on the regular interval."""
    reachable, _latency = await quick_check(company.gateway_ip)
    detail = (
        None
        if reachable
        else (
            f"Gateway IP {company.gateway_ip} is unreachable from the monitoring server. "
            "Verify the IP address, or ensure this server is on the same network."
        )
    )
    return CompanySaveResult(
        **CompanyOut.model_validate(company).model_dump(),
        gateway_reachable=reachable,
        reachability_detail=detail,
    )


@router.post("", response_model=CompanySaveResult, status_code=201, summary="Register a company network")
async def create_company(
    payload: CompanyCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    # Every registered network is monitored concurrently — no deactivation of others.
    company = Company(**payload.model_dump())
    db.add(company)
    db.commit()
    db.refresh(company)

    add_company_job(company)
    write_audit(db, "company_created", company.company_name, user.email, request)
    return await _check_reachability(company)


@router.put("/{company_id}", response_model=CompanySaveResult, summary="Update company settings")
async def update_company(
    company_id: int,
    payload: CompanyUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(company, field, value)
    db.commit()
    db.refresh(company)

    if company.is_active:
        reschedule_company_job(company)
    else:
        remove_company_job(company.id)
    write_audit(db, "company_updated", company.company_name, user.email, request)
    return await _check_reachability(company)


@router.delete("/{company_id}", summary="Delete a company record")
def delete_company(
    company_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    name = company.company_name
    remove_company_job(company_id)
    # Remove dependent rows first so the FK constraints hold on PostgreSQL too.
    incident_ids = [
        row.id for row in db.query(Incident).filter(Incident.company_id == company_id).all()
    ]
    if incident_ids:
        db.query(Notification).filter(Notification.incident_id.in_(incident_ids)).delete(
            synchronize_session=False
        )
    db.query(Incident).filter(Incident.company_id == company_id).delete(
        synchronize_session=False
    )
    db.query(MonitoringLog).filter(MonitoringLog.company_id == company_id).delete(
        synchronize_session=False
    )
    db.delete(company)
    db.commit()
    write_audit(db, "company_deleted", name, user.email, request)
    return {"message": f"'{name}' deleted successfully"}
