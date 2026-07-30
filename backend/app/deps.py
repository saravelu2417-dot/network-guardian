"""Shared FastAPI dependencies: current user resolution and role guards."""

from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuditLog, User
from app.security import decode_token

bearer_scheme = HTTPBearer(auto_error=False, description="Paste the access_token returned by POST /api/auth/login")


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated or session expired",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not credentials:
        raise credentials_error
    token = credentials.credentials

    payload = decode_token(token)
    if not payload or not payload.get("sub"):
        raise credentials_error

    user = db.query(User).filter(User.email == payload["sub"]).first()
    if not user or not user.is_active:
        raise credentials_error
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    """Role-based access control for write operations."""
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required for this action",
        )
    return user


def write_audit(
    db: Session,
    action: str,
    detail: str = "",
    actor_email: Optional[str] = None,
    request: Optional[Request] = None,
) -> None:
    entry = AuditLog(
        action=action,
        detail=detail,
        actor_email=actor_email,
        ip_address=request.client.host if request and request.client else None,
    )
    db.add(entry)
    db.commit()
