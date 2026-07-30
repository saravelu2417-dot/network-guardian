"""Pydantic request/response schemas."""

import ipaddress
import re
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

# --- Auth -------------------------------------------------------------------


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)
    remember_me: bool = False


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: "UserOut"


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=8)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: EmailStr
    phone: Optional[str] = None
    role: str
    created_at: datetime


class UserUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    current_password: Optional[str] = None
    new_password: Optional[str] = Field(default=None, min_length=8)


# --- Company ----------------------------------------------------------------


_DOTTED_QUAD_RE = re.compile(r"^\d{1,3}(\.\d{1,3}){3}$")


def _validate_host(value: Optional[str]) -> Optional[str]:
    """Accepts an IPv4/IPv6 address or a resolvable hostname."""
    if value is None or value == "":
        return None
    value = value.strip()
    try:
        ipaddress.ip_address(value)
        return value
    except ValueError:
        pass
    if _DOTTED_QUAD_RE.match(value):
        # Shaped like an IPv4 address (four dot-separated numbers) but failed
        # strict validation above — e.g. an out-of-range octet in
        # "999.999.999.999". Never let this fall through to the hostname
        # pattern below, which would otherwise wrongly accept it.
        raise ValueError(
            f"'{value}' is not a valid IPv4 address — each part must be 0–255"
        )
    hostname_re = r"^(?=.{1,253}$)([a-zA-Z0-9_](-?[a-zA-Z0-9_])*)(\.[a-zA-Z0-9](-?[a-zA-Z0-9])*)*$"
    if re.match(hostname_re, value):
        return value
    raise ValueError(f"'{value}' is not a valid IP address or hostname")


class CompanyBase(BaseModel):
    # city / isp_name are nullable here so legacy rows (created before these
    # fields existed) still validate on read — CompanyCreate is what actually
    # requires them for new submissions.
    company_name: str = Field(min_length=2, max_length=160)
    branch_name: Optional[str] = None
    city: Optional[str] = None
    gateway_ip: str
    router_ip: Optional[str] = None
    firewall_ip: Optional[str] = None
    isp_name: Optional[str] = None
    admin_email: EmailStr
    backup_email: Optional[EmailStr] = None
    monitoring_interval: int = Field(default=30, ge=10, le=3600)
    latency_threshold: float = Field(default=150.0, gt=0)
    packet_loss_threshold: float = Field(default=10.0, ge=0, le=100)
    speed_threshold: float = Field(default=5.0, ge=0)

    @field_validator("gateway_ip")
    @classmethod
    def _gateway(cls, v: str) -> str:
        result = _validate_host(v)
        if not result:
            raise ValueError("Gateway IP is required")
        return result

    @field_validator("router_ip", "firewall_ip")
    @classmethod
    def _optional_hosts(cls, v: Optional[str]) -> Optional[str]:
        return _validate_host(v)


class CompanyCreate(CompanyBase):
    city: str = Field(min_length=1, max_length=120)
    isp_name: str = Field(min_length=1, max_length=120)


class CompanyUpdate(BaseModel):
    company_name: Optional[str] = None
    branch_name: Optional[str] = None
    city: Optional[str] = None
    gateway_ip: Optional[str] = None
    router_ip: Optional[str] = None
    firewall_ip: Optional[str] = None
    isp_name: Optional[str] = None
    admin_email: Optional[EmailStr] = None
    backup_email: Optional[EmailStr] = None
    monitoring_interval: Optional[int] = Field(default=None, ge=10, le=3600)
    latency_threshold: Optional[float] = Field(default=None, gt=0)
    packet_loss_threshold: Optional[float] = Field(default=None, ge=0, le=100)
    speed_threshold: Optional[float] = Field(default=None, ge=0)

    @field_validator("gateway_ip", "router_ip", "firewall_ip")
    @classmethod
    def _hosts(cls, v: Optional[str]) -> Optional[str]:
        return _validate_host(v)


class CompanyOut(CompanyBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime
    updated_at: datetime


class CompanyWithStatus(CompanyOut):
    """Company row enriched with its most recent monitoring result, for the NOC table."""

    status: str = "pending"
    latency: Optional[float] = None
    packet_loss: Optional[float] = None
    last_checked: Optional[datetime] = None
    open_incidents: int = 0
    gateway_reachable: Optional[bool] = None


class CompanySaveResult(CompanyOut):
    """Returned on create/update — includes the result of an immediate reachability
    check from the monitoring server, so the UI can warn right away instead of
    waiting for the next scheduled cycle."""

    gateway_reachable: Optional[bool] = None
    reachability_detail: Optional[str] = None


# --- Monitoring -------------------------------------------------------------


class MonitoringLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    timestamp: datetime
    latency: Optional[float]
    jitter: Optional[float]
    packet_loss: float
    download_speed: Optional[float]
    upload_speed: Optional[float]
    dns_time: Optional[float]
    http_time: Optional[float]
    gateway_reachable: bool
    internet_reachable: bool
    status: str
    detail: Optional[str]


class StatusResponse(BaseModel):
    company: Optional[CompanyOut]
    status: str
    latency: Optional[float]
    jitter: Optional[float]
    packet_loss: float
    download_speed: Optional[float]
    upload_speed: Optional[float]
    dns_time: Optional[float]
    http_time: Optional[float]
    gateway_reachable: bool
    internet_reachable: bool
    last_checked: Optional[datetime]
    uptime_seconds: int
    detail: Optional[str] = None
    stats: Dict[str, Any] = {}
    open_incidents: int = 0


# --- Incidents --------------------------------------------------------------


class IncidentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    incident_type: str
    severity: str
    message: Optional[str]
    start_time: datetime
    end_time: Optional[datetime]
    duration_seconds: Optional[int]
    resolved: bool
    latency: Optional[float]
    packet_loss: Optional[float]
    download_speed: Optional[float]


class IncidentCreate(BaseModel):
    incident_type: str
    severity: str = "warning"
    message: Optional[str] = None


class IncidentUpdate(BaseModel):
    resolved: Optional[bool] = None
    severity: Optional[str] = None
    message: Optional[str] = None


# --- Notifications ----------------------------------------------------------


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    incident_id: Optional[int]
    recipient_email: str
    subject: str
    alert_type: str
    sent_time: datetime
    delivery_status: str
    error: Optional[str]


class SendEmailRequest(BaseModel):
    recipient: Optional[EmailStr] = None
    subject: str = "Network Guardian – Test Alert"
    message: str = "This is a test email from Network Guardian."


# --- Reports ----------------------------------------------------------------


class RecentMonitoringRow(BaseModel):
    """One row of the simplified Reports table — a single check, any company."""

    company_name: str
    gateway_ip: str
    status: str
    timestamp: datetime


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    report_type: str
    file_format: str
    period_start: datetime
    period_end: datetime
    generated_at: datetime
    file_path: str
    generated_by: Optional[str]


class GenerateReportRequest(BaseModel):
    report_type: str = Field(default="daily", pattern="^(daily|weekly|monthly|custom)$")
    file_format: str = Field(default="pdf", pattern="^(pdf|excel|csv)$")
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None


class ReportSummary(BaseModel):
    period_start: datetime
    period_end: datetime
    total_checks: int
    successful_checks: int
    failed_checks: int
    avg_latency: float
    avg_packet_loss: float
    avg_download: float
    avg_upload: float
    uptime_percentage: float
    total_downtime_seconds: int
    longest_downtime_seconds: int
    incident_count: int
    incidents_by_type: Dict[str, int]
    series: List[Dict[str, Any]]


# --- Settings ---------------------------------------------------------------


class SettingsOut(BaseModel):
    monitoring: Dict[str, Any]
    email: Dict[str, Any]
    notifications: Dict[str, Any]
    appearance: Dict[str, Any]
    profile: Optional[UserOut] = None


class SettingsUpdate(BaseModel):
    monitoring: Optional[Dict[str, Any]] = None
    email: Optional[Dict[str, Any]] = None
    notifications: Optional[Dict[str, Any]] = None
    appearance: Optional[Dict[str, Any]] = None


TokenResponse.model_rebuild()
