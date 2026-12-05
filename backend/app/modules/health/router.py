"""Health checks: liveness (the process answers) and readiness (MongoDB answers too).

Neither route needs a session or reveals anything beyond up/down: no versions, hosts or errors.
"""

import asyncio
import logging
from typing import Literal

from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from app.db import mongo

router = APIRouter(prefix="/health", tags=["health"])
logger = logging.getLogger(__name__)

READY_TIMEOUT_SECONDS = 2.0


class HealthOut(BaseModel):
    status: Literal["ok", "ready", "unavailable"]


@router.get("", response_model=HealthOut, summary="Liveness check")
async def live() -> HealthOut:
    return HealthOut(status="ok")


@router.get(
    "/ready",
    response_model=HealthOut,
    summary="Readiness check (pings MongoDB)",
    responses={503: {"model": HealthOut, "description": "MongoDB is unreachable"}},
)
async def ready(response: Response) -> HealthOut:
    try:
        await asyncio.wait_for(mongo.get_database().command("ping"), READY_TIMEOUT_SECONDS)
    except Exception:  # any failure means "not ready"; the detail goes to the log only
        logger.warning("readiness check failed: MongoDB did not answer", exc_info=True)
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        response.headers["Cache-Control"] = "no-store"
        return HealthOut(status="unavailable")
    response.headers["Cache-Control"] = "no-store"
    return HealthOut(status="ready")
