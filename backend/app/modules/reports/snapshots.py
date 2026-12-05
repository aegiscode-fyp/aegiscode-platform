"""Recording posture snapshots: called by ingest and by status changes."""

import logging
from typing import Literal

from beanie import PydanticObjectId

from app.modules.findings.models import Finding
from app.modules.reports.models import PostureSnapshot
from app.shared.enums import FindingStatus, Severity

logger = logging.getLogger("aegiscode.reports")

ACTIVE = [FindingStatus.OPEN.value, FindingStatus.CONFIRMED.value]


async def open_by_severity(project_id: PydanticObjectId) -> dict[str, int]:
    """Active findings per severity, every severity present (0 when none)."""
    cursor = await Finding.get_pymongo_collection().aggregate(
        [
            {"$match": {"project_id": project_id, "status": {"$in": ACTIVE}}},
            {"$group": {"_id": "$severity", "n": {"$sum": 1}}},
        ]
    )
    found = {str(row["_id"]): int(row["n"]) async for row in cursor}
    return {s.value: found.get(s.value, 0) for s in Severity}


async def record_snapshot(
    project_id: PydanticObjectId,
    org_id: PydanticObjectId,
    cause: Literal["scan", "status"],
    *,
    submission_id: PydanticObjectId | None = None,
    new: int = 0,
    fixed: int = 0,
    reopened: int = 0,
) -> None:
    """Best effort: a failed snapshot must never fail the scan or the status change itself."""
    try:
        await PostureSnapshot(
            project_id=project_id,
            org_id=org_id,
            cause=cause,
            submission_id=submission_id,
            open_by_severity=await open_by_severity(project_id),
            new=new,
            fixed=fixed,
            reopened=reopened,
        ).insert()
    except Exception:
        logger.exception("posture snapshot failed for project %s", project_id)
