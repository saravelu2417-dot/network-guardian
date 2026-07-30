"""Runtime settings: monitoring, email, notifications, appearance."""

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user, require_admin, write_audit
from app.models import Company, User
from app.schemas import SettingsOut, SettingsUpdate, UserOut
from app.services.scheduler import reschedule_company_job
from app.services.settings_store import get_setting, public_email_settings, set_setting

router = APIRouter(prefix="/api/settings", tags=["Settings"])


@router.get("", response_model=SettingsOut, summary="Read all application settings")
def read_settings(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    monitoring = get_setting(db, "monitoring")
    company = db.query(Company).filter(Company.is_active.is_(True)).order_by(Company.id.asc()).first()
    if company:
        # The company record is the source of truth for live thresholds.
        monitoring.update(
            {
                "monitoring_interval": company.monitoring_interval,
                "latency_threshold": company.latency_threshold,
                "packet_loss_threshold": company.packet_loss_threshold,
                "speed_threshold": company.speed_threshold,
            }
        )
    return SettingsOut(
        monitoring=monitoring,
        email=public_email_settings(db),
        notifications=get_setting(db, "notifications"),
        appearance=get_setting(db, "appearance"),
        profile=UserOut.model_validate(user),
    )


@router.put("", response_model=SettingsOut, summary="Update application settings")
def update_settings(
    payload: SettingsUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    if payload.monitoring:
        monitoring = dict(payload.monitoring)
        # Mirror threshold changes onto the active company so the engine picks them up.
        company = db.query(Company).filter(Company.is_active.is_(True)).order_by(Company.id.asc()).first()
        if company:
            for field in (
                "monitoring_interval",
                "latency_threshold",
                "packet_loss_threshold",
                "speed_threshold",
            ):
                if monitoring.get(field) is not None:
                    setattr(company, field, type(getattr(company, field))(monitoring[field]))
            db.commit()
            reschedule_company_job(company)
        set_setting(db, "monitoring", monitoring)

    if payload.email:
        email = dict(payload.email)
        # An unchanged masked password must not overwrite the stored secret.
        if email.get("smtp_password") in ("********", "", None):
            email.pop("smtp_password", None)
        set_setting(db, "email", email)

    if payload.notifications:
        set_setting(db, "notifications", dict(payload.notifications))
    if payload.appearance:
        set_setting(db, "appearance", dict(payload.appearance))

    write_audit(db, "settings_updated", ",".join(
        k for k, v in payload.model_dump().items() if v
    ), user.email, request)

    return read_settings(db=db, user=user)
