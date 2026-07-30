"""Password hashing, JWT issuing/verification and a simple in-memory rate limiter."""

import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Deque, Dict, Optional

import bcrypt
from jose import JWTError, jwt

from app.config import settings

# --- Passwords --------------------------------------------------------------


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except (ValueError, TypeError):
        return False


# --- JWT --------------------------------------------------------------------


def create_access_token(
    subject: str, role: str = "admin", remember: bool = False
) -> tuple[str, int]:
    """Returns (token, expires_in_seconds)."""
    minutes = (
        settings.REMEMBER_ME_EXPIRE_MINUTES
        if remember
        else settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    expire = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    payload = {"sub": subject, "role": role, "exp": expire, "iat": datetime.now(timezone.utc)}
    token = jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return token, minutes * 60


def decode_token(token: str) -> Optional[dict]:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None


# --- Rate limiting ----------------------------------------------------------

_attempts: Dict[str, Deque[float]] = defaultdict(deque)


def rate_limit_ok(key: str) -> bool:
    """Sliding-window limiter used to protect the login endpoint."""
    now = time.time()
    window = settings.LOGIN_WINDOW_SECONDS
    bucket = _attempts[key]
    while bucket and now - bucket[0] > window:
        bucket.popleft()
    if len(bucket) >= settings.LOGIN_MAX_ATTEMPTS:
        return False
    bucket.append(now)
    return True


def reset_rate_limit(key: str) -> None:
    _attempts.pop(key, None)
