# 🛡️ Network Guardian

**Company Internet Connectivity Monitoring System**

Network Guardian continuously monitors a company's **router / firewall / gateway** —
not an individual computer — and automatically detects **Internet Down**, **High
Latency**, **Packet Loss** and **Slow Internet**, raising incidents and emailing the
network administrator the moment something breaks.

---

## Table of Contents

1. [Features](#features)
2. [Technology Stack](#technology-stack)
3. [Quick Start (Docker)](#quick-start-docker)
4. [Quick Start (Local)](#quick-start-local)
5. [Production Deployment (Render + Vercel)](#production-deployment-render--vercel)
6. [Configuring Gmail Alerts](#configuring-gmail-alerts)
7. [Using the Application](#using-the-application)
8. [Project Structure](#project-structure)
9. [API Reference](#api-reference)
10. [Database Schema](#database-schema)
11. [Switching to PostgreSQL](#switching-to-postgresql)
12. [Security](#security)
13. [Troubleshooting](#troubleshooting)

---

## Features

### Monitoring Engine
- **ICMP ping** to the gateway → latency, jitter, packet loss
- **TCP handshake fallback** when ICMP is filtered, so a blocked ping is never
  mistaken for an outage
- **HTTP health check** to confirm real internet reachability
- **DNS resolution timing**
- **Throughput test** (download / upload Mbps), throttled so it doesn't hog bandwidth
- Runs on a configurable interval (10 s / 30 s / 1 min / 5 min) via APScheduler

### Automatic Incident Detection
Incidents open when a threshold is breached and **resolve themselves** when the
condition clears — each transition sends an email.

| Incident | Trigger | Severity |
|---|---|---|
| `offline` | Gateway or internet unreachable | 🔴 Critical |
| `high_latency` | Latency > threshold | 🟡 Warning |
| `packet_loss` | Packet loss ≥ threshold | 🟡 Warning |
| `slow_speed` | Download < threshold | 🟡 Warning |
| `dns_failure` | DNS resolution failed | 🟡 Warning |

### Email Alerting
Professional branded HTML emails via Gmail SMTP containing company name, incident
type, gateway IP, time, latency, packet loss, current speed, ISP, status and
duration. Every send attempt — success or failure — is recorded in
Notification History.

### Dashboard & UI
- Real-time updates over **WebSocket**, with automatic REST polling fallback
- Glassmorphism cards, blue/violet gradient theme, Framer Motion page transitions
- **Dark and light mode**, fully responsive down to mobile
- Loading skeletons, toast notifications, notification bell, live status badge
- Interactive charts with an accessibility-validated colour palette

### Reporting
Daily / weekly / monthly / custom-range reports exportable as **PDF, Excel and CSV**,
including uptime %, average latency, packet loss, downtime totals, longest outage,
incident counts and speed analysis.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Framer Motion, Recharts, React Hook Form |
| Backend | FastAPI, APScheduler, httpx, WebSockets, Uvicorn |
| Database | SQLAlchemy 2 — SQLite by default, PostgreSQL-ready |
| Auth | JWT (python-jose), bcrypt password hashing, role-based access control |
| Email | Gmail SMTP with HTML templates |
| Reports | ReportLab (PDF), openpyxl (Excel) |
| Deployment | Docker + Docker Compose |

---

## Quick Start (Docker)

**Prerequisites:** Docker Desktop running.

```bash
# 1. Configure the backend environment
cp backend/.env.example backend/.env
#    Edit backend/.env and set SMTP_USER + SMTP_PASSWORD (Gmail App Password)

# 2. Build and start the whole stack
docker compose up --build
```

| Service | URL |
|---|---|
| Dashboard | http://localhost:3000 |
| API | http://localhost:8000 |
| Swagger docs | http://localhost:8000/docs |

**Default login:** `admin@company.com` / `Admin@12345`

Stop with `Ctrl+C`, or `docker compose down`. Data persists in the `guardian-data`
volume; `docker compose down -v` wipes it.

---

## Quick Start (Local)

**Prerequisites:** Python 3.9+ and Node.js 18+.

```bash
./start.sh
```

That single command creates the Python virtualenv, installs both dependency sets,
seeds the database and starts the API on port 8000 and the web app on port 3000.

<details>
<summary>Manual, step by step</summary>

```bash
# Backend
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000

# Frontend (second terminal)
cd frontend
npm install
cp .env.example .env.local
npm run dev
```
</details>

---

## Production Deployment (Render + Vercel)

The backend deploys to **Render** as a Docker web service; the frontend deploys to
**Vercel**. Deploy the backend first — the frontend needs its URL.

### 1. Backend → Render

1. Push this repo to GitHub (already done if you're reading this from there).
2. In Render: **New → Blueprint**, select the repo. Render reads [render.yaml](render.yaml)
   and creates the `network-guardian-api` web service automatically.
3. Fill in the env vars Render prompts for (marked `sync: false` in `render.yaml`):
   `ADMIN_PASSWORD`, `SMTP_USER`, `SMTP_PASSWORD`.
4. Deploy. Note the resulting URL, e.g. `https://network-guardian-api.onrender.com`.

> **SQLite is ephemeral on Render's free plan** — data resets on every redeploy or
> restart. For anything beyond a demo, add a Render PostgreSQL instance and point
> `DATABASE_URL` at it (see [Switching to PostgreSQL](#switching-to-postgresql));
> no code changes are needed, `psycopg2-binary` is already a dependency.

If you'd rather not use the Blueprint, create the web service manually: runtime
**Docker**, root directory `backend`, health check path `/api/health`, and set the
same env vars from `backend/.env.production.example`.

### 2. Frontend → Vercel

1. In Vercel: **Add New → Project**, import the repo, set **Root Directory** to
   `frontend` (Next.js is auto-detected — no build command changes needed).
2. Under **Settings → Environment Variables** (Production), add:
   ```
   NEXT_PUBLIC_API_URL=https://network-guardian-api.onrender.com
   ```
   (your actual Render URL from step 1 — see [frontend/.env.production.example](frontend/.env.production.example)).
3. Deploy. Note the resulting URL, e.g. `https://network-guardian.vercel.app`.
   The frontend already reads `NEXT_PUBLIC_API_URL` for both REST calls and the
   live WebSocket feed (`http`/`https` is mapped to `ws`/`wss` automatically) —
   no code changes are required here either.

### 3. Close the loop: update backend CORS

Back in Render, update the `network-guardian-api` service's `CORS_ORIGINS` env var
to your real Vercel domain(s), comma-separated, no trailing slash:

```
CORS_ORIGINS=https://network-guardian.vercel.app
```

Save — Render redeploys automatically. Without this step the browser will block
API requests from the deployed frontend with a CORS error.

---

## Configuring Gmail Alerts

Email alerts require a **Gmail App Password** — your normal Gmail password will not
work.

1. Go to **myaccount.google.com → Security**
2. Enable **2-Step Verification** (required)
3. Open **App passwords**, create one for "Mail"
4. Copy the 16-character password
5. Put it in `backend/.env`:

```env
SMTP_USER=your.alerts@gmail.com
SMTP_PASSWORD=abcdefghijklmnop
```

You can also set this at runtime in the UI under **Settings → Email / SMTP**, then
press **Send Test Email** to confirm delivery.

> Until valid credentials are supplied, alerts are recorded in Notification History
> with status **Failed** and the exact SMTP error, so nothing fails silently.

---

## Using the Application

1. **Sign in** with the default administrator account.
2. **Company Setup** — enter your company name, **gateway IP** (e.g. `192.168.1.1`),
   optional router/firewall IPs, ISP, administrator email and thresholds. Press
   **Test** to probe the gateway before saving.
3. **Dashboard** — watch live status, latency, packet loss, throughput, uptime and
   statistics. The badge shows `LIVE` while the WebSocket is connected.
4. **Incidents** — filter, search, resolve or delete detected issues.
5. **Notifications** — full alert-email history with CSV/PDF export.
6. **Reports** — pick a period and download PDF, Excel or CSV.
7. **Settings** — profile, monitoring thresholds, SMTP, alert preferences, theme.

> **Finding your gateway IP:** macOS/Linux `ip route | grep default` or
> `netstat -rn | grep default`; Windows `ipconfig` → *Default Gateway*.
> The Setup page attempts to detect it automatically.

---

## Project Structure

```
network guard/
├── docker-compose.yml          # Full-stack orchestration
├── start.sh                    # One-command local launcher
│
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── main.py             # FastAPI app, CORS, lifespan, Swagger
│       ├── config.py           # Environment-driven settings
│       ├── database.py         # SQLAlchemy engine/session
│       ├── models.py           # All database tables
│       ├── schemas.py          # Pydantic request/response models + validation
│       ├── security.py         # bcrypt, JWT, rate limiting
│       ├── deps.py             # Auth dependencies, RBAC, audit logging
│       ├── seed.py             # Table creation + default admin
│       ├── routers/
│       │   ├── auth.py         # login, logout, profile, password reset
│       │   ├── company.py      # company CRUD + gateway suggestion
│       │   ├── monitoring.py   # status, history, manual probe
│       │   ├── incidents.py    # incident CRUD + summary
│       │   ├── notifications.py# history, exports, test email
│       │   ├── reports.py      # generation and download
│       │   ├── settings.py     # runtime settings
│       │   └── ws.py           # WebSocket live feed
│       └── services/
│           ├── monitor.py      # ICMP/TCP/HTTP/DNS/speed probes
│           ├── scheduler.py    # APScheduler monitoring loop + stats
│           ├── incidents.py    # incident lifecycle + alert dispatch
│           ├── email_service.py# Gmail SMTP + HTML templates
│           ├── reports.py      # PDF/Excel/CSV generation
│           ├── settings_store.py
│           └── ws_manager.py   # WebSocket broadcast registry
│
└── frontend/
    ├── Dockerfile
    └── src/
        ├── app/
        │   ├── login/page.tsx          # Glassmorphism auth screen
        │   └── (app)/                  # Protected routes
        │       ├── layout.tsx          # Sidebar + topbar + route guard
        │       ├── dashboard/page.tsx
        │       ├── setup/page.tsx
        │       ├── incidents/page.tsx
        │       ├── notifications/page.tsx
        │       ├── reports/page.tsx
        │       └── settings/page.tsx
        ├── components/
        │   ├── ui/                     # Button, Card, Input, Table, Badge…
        │   ├── layout/                 # Sidebar, Topbar
        │   ├── dashboard/              # StatCard, StatusHero
        │   └── charts/                 # Recharts + validated palette
        ├── hooks/use-live-status.ts    # WebSocket + polling fallback
        └── lib/api.ts                  # Typed API client
```

---

## API Reference

Interactive Swagger UI: **http://localhost:8000/docs**

### Authentication
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/login` | Authenticate, returns JWT |
| POST | `/api/auth/logout` | End session (audited) |
| GET | `/api/auth/me` | Current user |
| PUT | `/api/auth/me` | Update profile / password |
| POST | `/api/auth/forgot-password` | Request reset token |
| POST | `/api/auth/reset-password` | Complete reset |

### Company
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/company` | Active monitored network |
| GET | `/api/company/suggest` | Auto-detect host gateway |
| POST | `/api/company` | Register a network |
| PUT | `/api/company/{id}` | Update settings |
| DELETE | `/api/company/{id}` | Delete a record |

### Monitoring
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/monitoring/status` | Current status + statistics |
| GET | `/api/monitoring/history` | Historical samples |
| POST | `/api/monitoring/run` | Trigger a check immediately |
| GET | `/api/monitoring/ping?host=` | Ad-hoc diagnostic probe |
| WS | `/ws/live?token=` | Live status stream |

### Incidents · Notifications · Reports · Settings
| Method | Endpoint | Description |
|---|---|---|
| GET/POST/PUT/DELETE | `/api/incidents…` | Incident management |
| GET | `/api/notifications` | Alert history |
| GET | `/api/notifications/export` | CSV / PDF export |
| POST | `/api/notifications/send-email` | Send test email |
| GET | `/api/reports` | Generated report archive |
| GET | `/api/reports/summary` | Aggregated chart data |
| POST | `/api/reports/generate` | Generate + download |
| GET/PUT | `/api/settings` | Runtime settings |

---

## Database Schema

| Table | Purpose |
|---|---|
| `users` | Administrators — name, email, bcrypt hash, role, reset tokens |
| `companies` | Monitored network — gateway/router/firewall IP, ISP, emails, thresholds |
| `monitoring_logs` | One row per check — latency, jitter, packet loss, speeds, DNS, HTTP, status |
| `incidents` | Detected issues — type, severity, start/end, duration, resolved, metric snapshot |
| `notifications` | Every alert email — recipient, subject, type, delivery status, error |
| `reports` | Generated report archive — type, format, period, file path |
| `app_settings` | Runtime key/value settings (SMTP, alerts, appearance) |
| `audit_logs` | Security audit trail — actor, action, IP, timestamp |

Tables are created automatically on first boot.

---

## Switching to PostgreSQL

The models are database-agnostic — only the connection string changes.

1. Uncomment the `db` service and `guardian-postgres` volume in `docker-compose.yml`
2. Set in the backend environment:
   ```env
   DATABASE_URL=postgresql+psycopg2://guardian:guardian@db:5432/networkguard
   ```
3. `docker compose up --build`

The `psycopg2-binary` driver is already installed.

---

## Security

- **JWT authentication** with configurable expiry and "Remember me" sessions
- **bcrypt** password hashing with per-password salts
- **Role-based access control** — write operations require the `admin` role
- **Protected routes** on both client (route guard) and server (dependency)
- **Input validation** — Pydantic validators for IP addresses, emails and ranges
- **SQL injection protection** — SQLAlchemy parameterised queries throughout
- **Rate limiting** on login (sliding window, per IP)
- **Audit logging** of logins, configuration changes and deletions
- **Security headers** — `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`
- **Account-enumeration resistant** password reset
- **CORS allow-list** rather than a wildcard

**Before deploying to production:**
```bash
# Generate a strong secret
openssl rand -hex 32     # paste into SECRET_KEY
```
Also change `ADMIN_PASSWORD`, restrict `CORS_ORIGINS` to your real domain, and serve
behind HTTPS.

---

## Troubleshooting

| Symptom | Cause & fix |
|---|---|
| Emails show **Failed** | SMTP credentials missing/wrong. Use a Gmail **App Password**, not your login password. The exact SMTP error is shown in Notification History. |
| Detail says *"ICMP filtered; measured via TCP probe"* | The OS or container blocks raw ICMP. This is normal — the engine falls back to TCP handshake timing and keeps working. |
| Gateway shows unreachable | Confirm the IP with `ip route`/`ipconfig`. Some routers drop ICMP; try the router's LAN IP or a firewall IP that responds. |
| Badge stuck on *Reconnecting…* | The backend isn't running or `NEXT_PUBLIC_API_URL` is wrong. Check http://localhost:8000/api/health. |
| Dashboard says *No network configured* | Complete **Company Setup** first. |
| Port already in use | `lsof -ti:8000 \| xargs kill -9` (or `:3000`). |
| Login fails after changing `.env` | The admin user is seeded only on first boot. Delete `backend/data/network_guardian.db` (or `docker compose down -v`) to re-seed. |

---

## License

Built for internal company network monitoring.
