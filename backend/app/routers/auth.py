"""Authentication: login, logout, profile, password reset."""

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user, write_audit
from app.models import User, utcnow
from app.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserOut,
    UserUpdate,
)
from app.security import (
    create_access_token,
    hash_password,
    rate_limit_ok,
    reset_rate_limit,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse, summary="Authenticate an administrator")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    if not rate_limit_ok(f"login:{client_ip}"):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Please try again in a few minutes.",
        )

    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        write_audit(db, "login_failed", f"email={payload.email}", request=request)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been disabled")

    reset_rate_limit(f"login:{client_ip}")
    token, expires_in = create_access_token(user.email, user.role, payload.remember_me)
    write_audit(db, "login_success", f"role={user.role}", user.email, request)

    return TokenResponse(
        access_token=token, expires_in=expires_in, user=UserOut.model_validate(user)
    )


@router.post("/logout", summary="Invalidate the client session")
def logout(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # Stateless JWT: the client discards the token; we record the event for audit.
    write_audit(db, "logout", "", user.email, request)
    return {"message": "Logged out successfully"}


@router.get("/me", response_model=UserOut, summary="Current authenticated user")
def me(user: User = Depends(get_current_user)):
    return user


@router.put("/me", response_model=UserOut, summary="Update profile / change password")
def update_me(
    payload: UserUpdate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.new_password:
        if not payload.current_password or not verify_password(
            payload.current_password, user.password_hash
        ):
            raise HTTPException(status_code=400, detail="Current password is incorrect")
        user.password_hash = hash_password(payload.new_password)

    if payload.name:
        user.name = payload.name
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.email and payload.email.lower() != user.email:
        if db.query(User).filter(User.email == payload.email.lower()).first():
            raise HTTPException(status_code=409, detail="That email is already registered")
        user.email = payload.email.lower()

    db.commit()
    db.refresh(user)
    write_audit(db, "profile_updated", "", user.email, request)
    return user


@router.post("/forgot-password", summary="Request a password reset token")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    # Always return 200 so the endpoint cannot be used to enumerate accounts.
    response = {
        "message": "If that email is registered, a reset link has been sent to it."
    }
    if not user:
        return response

    token = secrets.token_urlsafe(32)
    user.reset_token = token
    user.reset_token_expires = utcnow() + timedelta(hours=1)
    db.commit()

    from app.config import settings as env_settings
    from app.services.email_service import _send_smtp, get_smtp_config
    from app.models import Notification

    cfg = get_smtp_config(db)
    html = (
        "<div style='font-family:sans-serif;max-width:520px;margin:auto;padding:24px'>"
        "<h2 style='color:#4F46E5'>🛡️ Network Guardian</h2>"
        "<p>A password reset was requested for your account.</p>"
        f"<p>Your reset token (valid for 1 hour):</p>"
        f"<p style='font-family:monospace;background:#F1F5F9;padding:12px;"
        f"border-radius:8px;word-break:break-all'>{token}</p>"
        "<p style='color:#64748B;font-size:12px'>If you did not request this, ignore this email.</p>"
        "</div>"
    )
    try:
        _send_smtp(cfg, [user.email], "Network Guardian — Password Reset", html, token)
        delivery, error = "sent", None
    except Exception as exc:  # noqa: BLE001
        delivery, error = "failed", str(exc)[:900]

    db.add(
        Notification(
            recipient_email=user.email,
            subject="Network Guardian — Password Reset",
            alert_type="password_reset",
            delivery_status=delivery,
            error=error,
        )
    )
    db.commit()

    if env_settings.ENVIRONMENT != "production":
        # Development convenience so the flow is testable without a mailbox.
        response["dev_token"] = token
        response["delivery_status"] = delivery
    return response


@router.post("/reset-password", summary="Complete a password reset")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.reset_token == payload.token).first()
    if not user or not user.reset_token_expires or user.reset_token_expires < utcnow():
        raise HTTPException(status_code=400, detail="Invalid or expired reset token")

    user.password_hash = hash_password(payload.new_password)
    user.reset_token = None
    user.reset_token_expires = None
    db.commit()
    return {"message": "Password updated successfully. You can now sign in."}
