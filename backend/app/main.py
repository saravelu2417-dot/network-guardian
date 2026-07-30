"""Network Guardian — FastAPI application entrypoint.

Boots the database, mounts every router, starts the APScheduler monitoring loop
and exposes interactive Swagger documentation at /docs.
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.routers import auth, company, incidents, monitoring, notifications, reports
from app.routers import settings as settings_router
from app.routers import ws
from app.seed import init_db
from app.services.scheduler import shutdown_scheduler, start_scheduler
from app.services.ws_manager import manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s %(name)s  %(message)s",
)
log = logging.getLogger("networkguard")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    start_scheduler()
    log.info("%s API ready — docs at /docs", settings.APP_NAME)
    yield
    shutdown_scheduler()


app = FastAPI(
    title="Network Guardian API",
    description=(
        "Company internet connectivity monitoring system.\n\n"
        "Continuously probes the company **gateway / router** with ICMP, HTTP, DNS and "
        "throughput checks, raises incidents on threshold breaches and dispatches "
        "email alerts to the network administrator."
    ),
    version="1.0.0",
    lifespan=lifespan,
    swagger_ui_parameters={"persistAuthorization": True},
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Report-Id"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    log.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal error occurred. Please check the server logs."},
    )


app.include_router(auth.router)
app.include_router(company.router)
app.include_router(monitoring.router)
app.include_router(incidents.router)
app.include_router(notifications.router)
app.include_router(reports.router)
app.include_router(settings_router.router)
app.include_router(ws.router)


@app.get("/", tags=["Health"], summary="Service banner")
def root():
    return {
        "service": settings.APP_NAME,
        "version": "1.0.0",
        "status": "running",
        "docs": "/docs",
    }


@app.get("/api/health", tags=["Health"], summary="Health check")
def health():
    return {
        "status": "healthy",
        "environment": settings.ENVIRONMENT,
        "websocket_clients": manager.count,
    }
