from datetime import datetime
from typing import Any

from beanie import PydanticObjectId
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import ConflictError
from app.modules.api_keys.models import ApiKey
from app.modules.findings.models import Finding, ScanSubmission
from app.modules.projects.models import Project
from app.modules.reports.models import PostureSnapshot, Report
from app.shared.enums import FindingStatus

OpenCounts = dict[PydanticObjectId, dict[str, int]]
_OPEN = [FindingStatus.OPEN.value, FindingStatus.CONFIRMED.value]


class ProjectRepository:
    async def get(self, project_id: PydanticObjectId) -> Project | None:
        return await Project.get(project_id)

    async def list_for_org(self, org_id: PydanticObjectId) -> list[Project]:
        return await Project.find(Project.org_id == org_id).sort("name_key").to_list()

    async def open_findings_by_severity(self, project_ids: list[PydanticObjectId]) -> OpenCounts:
        """Open and confirmed findings per project and severity, in one aggregation."""
        if not project_ids:
            return {}
        rows = await Finding.get_pymongo_collection().aggregate(
            [
                {
                    "$match": {
                        "project_id": {"$in": project_ids},
                        "status": {"$in": _OPEN},
                    }
                },
                {"$group": {"_id": {"p": "$project_id", "s": "$severity"}, "n": {"$sum": 1}}},
            ]
        )
        result: OpenCounts = {}
        async for row in rows:
            result.setdefault(row["_id"]["p"], {})[row["_id"]["s"]] = row["n"]
        return result

    async def count_by_org(self, org_ids: list[PydanticObjectId]) -> dict[PydanticObjectId, int]:
        pipeline: list[dict[str, Any]] = [
            {"$match": {"org_id": {"$in": org_ids}}},
            {"$group": {"_id": "$org_id", "count": {"$sum": 1}}},
        ]
        rows = await Project.get_pymongo_collection().aggregate(pipeline)
        return {row["_id"]: row["count"] async for row in rows}

    async def create(self, project: Project) -> Project:
        try:
            await project.insert()
        except DuplicateKeyError as exc:
            raise ConflictError(
                "A project with this name already exists in the organization.",
                code="project_name_taken",
            ) from exc
        return project

    async def save(self, project: Project) -> Project:
        try:
            await project.save()
        except DuplicateKeyError as exc:
            raise ConflictError(
                "A project with this name already exists in the organization.",
                code="project_name_taken",
            ) from exc
        return project

    async def delete_with_data(self, project_id: PydanticObjectId) -> dict[str, int]:
        """Delete a project and everything stored for it; returns how many of each were removed.

        The API key goes first, so no new scan can arrive while the rest is deleted. The audit
        log is kept: it belongs to the organization and records this deletion too.
        """
        match = {"project_id": project_id}
        counts = {
            "api_keys": (await ApiKey.get_pymongo_collection().delete_many(match)).deleted_count
        }
        await Project.get_pymongo_collection().delete_one({"_id": project_id})
        for name, model in (
            ("findings", Finding),
            ("scans", ScanSubmission),
            ("snapshots", PostureSnapshot),
            ("reports", Report),
        ):
            counts[name] = (await model.get_pymongo_collection().delete_many(match)).deleted_count
        return counts

    async def touch_last_scan(self, project_id: PydanticObjectId, at: datetime) -> None:
        await Project.get_pymongo_collection().update_one(
            {"_id": project_id}, {"$set": {"last_scan_at": at}}
        )
