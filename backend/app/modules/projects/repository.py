from datetime import datetime
from typing import Any

from beanie import PydanticObjectId
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import ConflictError
from app.modules.projects.models import Project


class ProjectRepository:
    async def get(self, project_id: PydanticObjectId) -> Project | None:
        return await Project.get(project_id)

    async def list_for_org(self, org_id: PydanticObjectId) -> list[Project]:
        return await Project.find(Project.org_id == org_id).sort("name_key").to_list()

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

    async def touch_last_scan(self, project_id: PydanticObjectId, at: datetime) -> None:
        await Project.get_pymongo_collection().update_one(
            {"_id": project_id}, {"$set": {"last_scan_at": at}}
        )
