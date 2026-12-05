"""Version 1 of the HTTP API: every module router is mounted here under /api/v1."""

from fastapi import APIRouter

from app.modules.api_keys.router import router as api_keys_router
from app.modules.audit.router import router as audit_router
from app.modules.auth.router import router as auth_router
from app.modules.findings.router import router as findings_router
from app.modules.health.router import router as health_router
from app.modules.ingest.router import router as ingest_router
from app.modules.invitations.router import router as invitations_router
from app.modules.organizations.router import router as organizations_router
from app.modules.projects.router import router as projects_router
from app.modules.reports.router import router as reports_router

API_PREFIX = "/api/v1"
INGEST_PATH = f"{API_PREFIX}/ingest"

api_router = APIRouter(prefix=API_PREFIX)
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(organizations_router)
api_router.include_router(invitations_router)
api_router.include_router(projects_router)
api_router.include_router(api_keys_router)
api_router.include_router(ingest_router)
api_router.include_router(findings_router)
api_router.include_router(reports_router)
api_router.include_router(audit_router)
