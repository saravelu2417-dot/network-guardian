"""JSON key/value settings persisted in the app_settings table."""

import json
from typing import Any, Dict

from sqlalchemy.orm import Session

from app.config import settings as env_settings
from app.models import AppSetting

DEFAULTS: Dict[str, Dict[str, Any]] = {
    "monitoring": {
        "monitoring_interval": env_settings.DEFAULT_MONITOR_INTERVAL,
        "latency_threshold": 150,
        "packet_loss_threshold": 10,
        "speed_threshold": 5,
        "auto_refresh": True,
        "speedtest_every_n_cycles": env_settings.SPEEDTEST_EVERY_N_CYCLES,
    },
    "email": {
        "smtp_host": env_settings.SMTP_HOST,
        "smtp_port": env_settings.SMTP_PORT,
        "smtp_user": env_settings.SMTP_USER or "",
        "smtp_password": "",  # never returned to the client
        "from_name": env_settings.SMTP_FROM_NAME,
    },
    "notifications": {
        "email_alerts": True,
        "browser_notifications": True,
        "sound_alerts": False,
        "sms_alerts": False,
        "alert_on_restore": True,
        "cooldown_minutes": 10,
    },
    "appearance": {
        "theme": "dark",
        "accent": "violet",
        "language": "en",
        "timezone": "Asia/Kolkata",
    },
}


def get_setting(db: Session, key: str, default: Any = None) -> Dict[str, Any]:
    row = db.query(AppSetting).filter(AppSetting.key == key).first()
    base = dict(DEFAULTS.get(key, {}))
    if row and row.value:
        try:
            base.update(json.loads(row.value))
        except json.JSONDecodeError:
            pass
    return base if base else (default if default is not None else {})


def set_setting(db: Session, key: str, value: Dict[str, Any]) -> Dict[str, Any]:
    current = get_setting(db, key)
    current.update({k: v for k, v in value.items() if v is not None})
    row = db.query(AppSetting).filter(AppSetting.key == key).first()
    if row:
        row.value = json.dumps(current)
    else:
        db.add(AppSetting(key=key, value=json.dumps(current)))
    db.commit()
    return current


def public_email_settings(db: Session) -> Dict[str, Any]:
    """SMTP settings with the password masked for client responses."""
    cfg = get_setting(db, "email")
    cfg = dict(cfg)
    cfg["smtp_password"] = "********" if cfg.get("smtp_password") else ""
    cfg["configured"] = bool(cfg.get("smtp_user")) and bool(
        get_setting(db, "email").get("smtp_password") or env_settings.SMTP_PASSWORD
    )
    return cfg
