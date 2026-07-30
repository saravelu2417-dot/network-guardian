"""Application configuration loaded from environment variables / .env file."""

from functools import lru_cache
from typing import List, Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # --- Core ---------------------------------------------------------------
    APP_NAME: str = "Network Guardian"
    ENVIRONMENT: str = "development"

    # SQLite by default so the stack boots with zero setup.
    # Swap to PostgreSQL by setting:
    #   DATABASE_URL=postgresql+psycopg2://user:pass@host:5432/networkguard
    DATABASE_URL: str = "sqlite:///./data/network_guardian.db"

    # --- Security -----------------------------------------------------------
    SECRET_KEY: str = "CHANGE-ME-IN-PRODUCTION-please-use-a-long-random-string"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 8          # normal session
    REMEMBER_ME_EXPIRE_MINUTES: int = 60 * 24 * 30     # "Remember me" session
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Login rate limiting (per IP)
    LOGIN_MAX_ATTEMPTS: int = 10
    LOGIN_WINDOW_SECONDS: int = 300

    # --- Bootstrap administrator -------------------------------------------
    ADMIN_EMAIL: str = "admin@company.com"
    ADMIN_PASSWORD: str = "Admin@12345"
    ADMIN_NAME: str = "Network Administrator"

    # --- SMTP (Gmail) -------------------------------------------------------
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = None
    SMTP_FROM_NAME: str = "Network Guardian"
    SMTP_USE_TLS: bool = True

    # --- Monitoring defaults ------------------------------------------------
    DEFAULT_MONITOR_INTERVAL: int = 30          # seconds
    HTTP_HEALTH_URL: str = "https://www.google.com/generate_204"
    DNS_TEST_HOST: str = "www.google.com"
    SPEEDTEST_DOWN_URL: str = "https://speed.cloudflare.com/__down?bytes=3000000"
    SPEEDTEST_UP_URL: str = "https://speed.cloudflare.com/__up"
    SPEEDTEST_EVERY_N_CYCLES: int = 10          # speed test is expensive; run rarely
    PING_COUNT: int = 5

    REPORTS_DIR: str = "./data/reports"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
