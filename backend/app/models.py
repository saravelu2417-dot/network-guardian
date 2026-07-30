"""Database models for Network Guardian."""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    phone: Mapped[Optional[str]] = mapped_column(String(40))
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), default="admin")  # admin | viewer
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    reset_token: Mapped[Optional[str]] = mapped_column(String(255))
    reset_token_expires: Mapped[Optional[datetime]] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Company(Base):
    """The monitored network. One row = one company/branch gateway."""

    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_name: Mapped[str] = mapped_column(String(160), nullable=False)
    branch_name: Mapped[Optional[str]] = mapped_column(String(160))
    city: Mapped[Optional[str]] = mapped_column(String(120))
    gateway_ip: Mapped[str] = mapped_column(String(64), nullable=False)
    router_ip: Mapped[Optional[str]] = mapped_column(String(64))
    firewall_ip: Mapped[Optional[str]] = mapped_column(String(64))
    isp_name: Mapped[Optional[str]] = mapped_column(String(120))
    admin_email: Mapped[str] = mapped_column(String(255), nullable=False)
    backup_email: Mapped[Optional[str]] = mapped_column(String(255))

    monitoring_interval: Mapped[int] = mapped_column(Integer, default=30)   # seconds
    latency_threshold: Mapped[float] = mapped_column(Float, default=150.0)  # ms
    packet_loss_threshold: Mapped[float] = mapped_column(Float, default=10.0)  # %
    speed_threshold: Mapped[float] = mapped_column(Float, default=5.0)      # Mbps

    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    logs: Mapped[list["MonitoringLog"]] = relationship(back_populates="company")
    incidents: Mapped[list["Incident"]] = relationship(back_populates="company")


class MonitoringLog(Base):
    """One row per monitoring cycle."""

    __tablename__ = "monitoring_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)

    latency: Mapped[Optional[float]] = mapped_column(Float)          # ms (avg RTT)
    jitter: Mapped[Optional[float]] = mapped_column(Float)           # ms
    packet_loss: Mapped[float] = mapped_column(Float, default=0.0)   # %
    download_speed: Mapped[Optional[float]] = mapped_column(Float)   # Mbps
    upload_speed: Mapped[Optional[float]] = mapped_column(Float)     # Mbps
    dns_time: Mapped[Optional[float]] = mapped_column(Float)         # ms
    http_time: Mapped[Optional[float]] = mapped_column(Float)        # ms

    gateway_reachable: Mapped[bool] = mapped_column(Boolean, default=False)
    internet_reachable: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="offline")  # online|slow|offline
    detail: Mapped[Optional[str]] = mapped_column(Text)

    company: Mapped["Company"] = relationship(back_populates="logs")


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)

    # offline | high_latency | packet_loss | slow_speed | dns_failure
    incident_type: Mapped[str] = mapped_column(String(40), index=True)
    severity: Mapped[str] = mapped_column(String(20), default="warning")  # critical|warning|info
    message: Mapped[Optional[str]] = mapped_column(Text)

    start_time: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    end_time: Mapped[Optional[datetime]] = mapped_column(DateTime)
    duration_seconds: Mapped[Optional[int]] = mapped_column(Integer)
    resolved: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    # Snapshot of the metrics that triggered the incident
    latency: Mapped[Optional[float]] = mapped_column(Float)
    packet_loss: Mapped[Optional[float]] = mapped_column(Float)
    download_speed: Mapped[Optional[float]] = mapped_column(Float)

    company: Mapped["Company"] = relationship(back_populates="incidents")
    notifications: Mapped[list["Notification"]] = relationship(back_populates="incident")


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    incident_id: Mapped[Optional[int]] = mapped_column(ForeignKey("incidents.id"), index=True)
    recipient_email: Mapped[str] = mapped_column(String(255))
    subject: Mapped[str] = mapped_column(String(255))
    alert_type: Mapped[str] = mapped_column(String(40))          # e.g. offline / restored
    sent_time: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    delivery_status: Mapped[str] = mapped_column(String(20), default="pending")  # sent|failed
    error: Mapped[Optional[str]] = mapped_column(Text)

    incident: Mapped[Optional["Incident"]] = relationship(back_populates="notifications")


class Report(Base):
    __tablename__ = "reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    report_type: Mapped[str] = mapped_column(String(20))   # daily|weekly|monthly|custom
    file_format: Mapped[str] = mapped_column(String(10))   # pdf|excel|csv
    period_start: Mapped[datetime] = mapped_column(DateTime)
    period_end: Mapped[datetime] = mapped_column(DateTime)
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    file_path: Mapped[str] = mapped_column(String(500))
    generated_by: Mapped[Optional[str]] = mapped_column(String(255))


class AppSetting(Base):
    """Key/value store for runtime-editable settings (SMTP, notifications, theme)."""

    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[Optional[str]] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    actor_email: Mapped[Optional[str]] = mapped_column(String(255))
    action: Mapped[str] = mapped_column(String(120))
    detail: Mapped[Optional[str]] = mapped_column(Text)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64))
