"""Network probing engine.

Performs, per cycle, against the company GATEWAY/ROUTER (not the local machine):
  * ICMP ping  -> latency, jitter, packet loss
  * HTTP health check -> internet reachability
  * DNS resolution -> resolver health
  * Speed test (throttled) -> download / upload Mbps

Runs entirely with the standard `ping` binary plus httpx, so it works inside a
container. When ICMP is blocked (common in restricted container networks) it
falls back to a TCP handshake timing probe so latency/packet-loss are still
measured rather than reported as a false outage.
"""

from __future__ import annotations

import asyncio
import platform
import re
import socket
import statistics
import time
from dataclasses import dataclass, field
from typing import List, Optional

import httpx

from app.config import settings

IS_WINDOWS = platform.system().lower() == "windows"


@dataclass
class ProbeResult:
    latency: Optional[float] = None
    jitter: Optional[float] = None
    packet_loss: float = 100.0
    dns_time: Optional[float] = None
    http_time: Optional[float] = None
    download_speed: Optional[float] = None
    upload_speed: Optional[float] = None
    gateway_reachable: bool = False
    internet_reachable: bool = False
    status: str = "offline"
    details: List[str] = field(default_factory=list)

    @property
    def detail(self) -> str:
        return " | ".join(self.details)


# --- ICMP -------------------------------------------------------------------


def _build_ping_cmd(host: str, count: int, timeout_s: int) -> List[str]:
    if IS_WINDOWS:
        return ["ping", "-n", str(count), "-w", str(timeout_s * 1000), host]
    # -c count, -W per-packet timeout (s), -i interval
    return ["ping", "-c", str(count), "-W", str(timeout_s), "-i", "0.3", host]


_RTT_RE = re.compile(r"time[=<]\s*([\d.]+)\s*ms", re.IGNORECASE)
_LOSS_RE = re.compile(r"([\d.]+)%\s*(?:packet\s*)?loss", re.IGNORECASE)


async def icmp_ping(host: str, count: Optional[int] = None) -> tuple:
    """Returns (avg_latency_ms, jitter_ms, packet_loss_pct, ok, note)."""
    count = count or settings.PING_COUNT
    cmd = _build_ping_cmd(host, count, timeout_s=2)
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=count * 3 + 5)
    except (FileNotFoundError, asyncio.TimeoutError, OSError) as exc:
        return None, None, 100.0, False, f"ping unavailable ({type(exc).__name__})"

    output = stdout.decode(errors="ignore")
    rtts = [float(m) for m in _RTT_RE.findall(output)]
    loss_match = _LOSS_RE.search(output)

    if loss_match:
        loss = float(loss_match.group(1))
    else:
        loss = 100.0 if not rtts else round((1 - len(rtts) / count) * 100, 2)

    if not rtts:
        return None, None, 100.0, False, "no ICMP replies"

    avg = round(statistics.fmean(rtts), 2)
    jitter = round(statistics.pstdev(rtts), 2) if len(rtts) > 1 else 0.0
    return avg, jitter, round(loss, 2), True, ""


async def quick_check(host: str) -> tuple:
    """A fast, single-attempt reachability probe for immediate UI feedback right
    after Save — NOT the authoritative monitoring result (the scheduled cycle's
    full icmp_ping/tcp_probe with retries does that). Returns (reachable, latency_ms)."""
    latency, _jitter, _loss, ok, _note = await icmp_ping(host, count=1)
    if ok:
        return True, latency
    _, _, _, tcp_ok = await tcp_probe(host, attempts=1)
    return tcp_ok, None


async def tcp_probe(host: str, port: int = 443, attempts: int = 4) -> tuple:
    """Fallback latency probe using TCP connect time when ICMP is filtered."""
    rtts: List[float] = []
    for _ in range(attempts):
        start = time.perf_counter()
        try:
            _, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port), timeout=2.5
            )
            rtts.append((time.perf_counter() - start) * 1000)
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:  # noqa: BLE001 - close errors are irrelevant here
                pass
        except Exception:  # noqa: BLE001 - a failed connect counts as a lost packet
            pass
        await asyncio.sleep(0.15)

    loss = round((1 - len(rtts) / attempts) * 100, 2)
    if not rtts:
        return None, None, 100.0, False
    avg = round(statistics.fmean(rtts), 2)
    jitter = round(statistics.pstdev(rtts), 2) if len(rtts) > 1 else 0.0
    return avg, jitter, loss, True


# --- DNS / HTTP -------------------------------------------------------------


async def dns_check(hostname: Optional[str] = None) -> Optional[float]:
    hostname = hostname or settings.DNS_TEST_HOST
    start = time.perf_counter()
    try:
        await asyncio.get_running_loop().getaddrinfo(hostname, 443)
        return round((time.perf_counter() - start) * 1000, 2)
    except Exception:  # noqa: BLE001
        return None


async def http_check(url: Optional[str] = None) -> tuple:
    """Returns (response_time_ms, ok)."""
    url = url or settings.HTTP_HEALTH_URL
    start = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            resp = await client.get(url)
        elapsed = round((time.perf_counter() - start) * 1000, 2)
        return elapsed, resp.status_code < 500
    except Exception:  # noqa: BLE001
        return None, False


# --- Speed test -------------------------------------------------------------


async def speed_test() -> tuple:
    """Lightweight throughput measurement. Returns (download_mbps, upload_mbps)."""
    download = upload = None

    try:
        start = time.perf_counter()
        total = 0
        async with httpx.AsyncClient(timeout=25.0) as client:
            async with client.stream("GET", settings.SPEEDTEST_DOWN_URL) as resp:
                async for chunk in resp.aiter_bytes():
                    total += len(chunk)
        elapsed = time.perf_counter() - start
        if elapsed > 0 and total > 0:
            download = round((total * 8) / elapsed / 1_000_000, 2)
    except Exception:  # noqa: BLE001
        download = None

    try:
        payload = b"0" * 1_000_000  # 1 MB
        start = time.perf_counter()
        async with httpx.AsyncClient(timeout=25.0) as client:
            await client.post(settings.SPEEDTEST_UP_URL, content=payload)
        elapsed = time.perf_counter() - start
        if elapsed > 0:
            upload = round((len(payload) * 8) / elapsed / 1_000_000, 2)
    except Exception:  # noqa: BLE001
        upload = None

    return download, upload


# --- Orchestration ----------------------------------------------------------


async def run_probe(
    gateway_ip: str,
    router_ip: Optional[str] = None,
    latency_threshold: float = 150.0,
    packet_loss_threshold: float = 10.0,
    speed_threshold: float = 5.0,
    include_speed: bool = False,
) -> ProbeResult:
    """Run one full monitoring cycle and classify the connection."""
    result = ProbeResult()

    ping_task = asyncio.create_task(icmp_ping(gateway_ip))
    dns_task = asyncio.create_task(dns_check())
    http_task = asyncio.create_task(http_check())
    speed_task = asyncio.create_task(speed_test()) if include_speed else None

    latency, jitter, loss, ok, note = await ping_task

    if not ok:
        # ICMP blocked or host unreachable — confirm with a TCP handshake before
        # declaring the gateway down.
        t_lat, t_jit, t_loss, t_ok = await tcp_probe(gateway_ip)
        if t_ok:
            latency, jitter, loss, ok = t_lat, t_jit, t_loss, True
            result.details.append("ICMP filtered; measured via TCP probe")
        elif note:
            result.details.append(note)

    result.latency = latency
    result.jitter = jitter
    result.packet_loss = loss
    result.gateway_reachable = ok

    if router_ip and router_ip != gateway_ip and not ok:
        r_lat, r_jit, r_loss, r_ok, _ = await icmp_ping(router_ip, count=3)
        if r_ok:
            result.details.append(f"Router {router_ip} reachable ({r_lat} ms)")
        else:
            result.details.append(f"Router {router_ip} unreachable")

    result.dns_time = await dns_task
    http_time, http_ok = await http_task
    result.http_time = http_time
    result.internet_reachable = http_ok

    if speed_task is not None:
        result.download_speed, result.upload_speed = await speed_task

    # --- Classification -----------------------------------------------------
    # Status is decided ENTIRELY by the configured Gateway IP's own reachability
    # and latency/packet-loss — never by the auxiliary HTTP/DNS/speed probes.
    # Those extra checks still run and their raw numbers are still recorded
    # (dns_time, http_time, download_speed, internet_reachable) for diagnostics,
    # but a fully working gateway is never reported Offline/Degraded just
    # because a hardcoded external target (e.g. google.com) is unreachable.
    if not result.gateway_reachable:
        result.status = "offline"
        result.details.append(
            f"Gateway IP {gateway_ip} is unreachable from the monitoring server. "
            "Verify the IP address, or ensure this server is on the same network."
        )
    elif result.packet_loss >= packet_loss_threshold:
        result.status = "slow"
        result.details.append(
            f"Packet loss {result.packet_loss}% ≥ threshold {packet_loss_threshold}%"
        )
    elif result.latency is not None and result.latency > latency_threshold:
        result.status = "slow"
        result.details.append(
            f"Latency {result.latency} ms > threshold {latency_threshold} ms"
        )
    else:
        result.status = "online"
        if not result.details:
            result.details.append(f"Gateway {gateway_ip} responding normally")

    return result


def resolve_default_gateway() -> Optional[str]:
    """Best-effort discovery of the local default gateway, used to prefill setup."""
    try:
        import subprocess

        if IS_WINDOWS:
            out = subprocess.check_output(["ipconfig"], text=True, timeout=5)
            m = re.search(r"Default Gateway[ .]*:\s*([\d.]+)", out)
            return m.group(1) if m else None
        out = subprocess.check_output(
            ["sh", "-c", "ip route 2>/dev/null | awk '/default/ {print $3; exit}' "
                         "|| netstat -rn | awk '/^default/ {print $2; exit}'"],
            text=True,
            timeout=5,
        ).strip()
        return out or None
    except Exception:  # noqa: BLE001
        return None


def local_ip() -> Optional[str]:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:  # noqa: BLE001
        return None
