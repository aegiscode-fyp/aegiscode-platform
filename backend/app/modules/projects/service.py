"""Projects inside an organization. Each project later gets one ingest API key."""

import logging

from app.api.access import OrgContext, ProjectContext
from app.core.exceptions import ConflictError, UnprocessableError
from app.modules.api_keys.repository import ApiKeyRepository
from app.modules.audit.models import AuditAction
from app.modules.audit.service import record as audit
from app.modules.projects.models import Project
from app.modules.projects.repository import ProjectRepository
from app.modules.projects.schemas import (
    ProjectCreateIn,
    ProjectDeleteIn,
    ProjectOut,
    ProjectUpdateIn,
)
from app.shared.enums import Role, Severity

logger = logging.getLogger(__name__)

MAX_PROJECTS_PER_ORG = 200


class ProjectService:
    def __init__(self, projects: ProjectRepository, api_keys: ApiKeyRepository) -> None:
        self.projects = projects
        self.api_keys = api_keys

    async def create(self, ctx: OrgContext, data: ProjectCreateIn) -> ProjectOut:
        ctx.require_admin()
        existing = await self.projects.list_for_org(ctx.org_id)
        if len(existing) >= MAX_PROJECTS_PER_ORG:
            raise ConflictError("This organization has reached its project limit.")
        project = await self.projects.create(
            Project(
                org_id=ctx.org_id,
                name=data.name,
                name_key=data.name.casefold(),
                description=data.description or None,
                created_by=ctx.user_id,
            )
        )
        await audit(
            AuditAction.PROJECT_CREATED,
            org_id=ctx.org_id,
            actor_id=ctx.user_id,
            project_id=project.id,
            project=project.name,
        )
        return self._out(project, ctx.membership.role, has_api_key=False)

    async def list_for_org(self, ctx: OrgContext) -> list[ProjectOut]:
        projects = await self.projects.list_for_org(ctx.org_id)
        ids = [p.id for p in projects if p.id]
        with_keys = await self.api_keys.projects_with_active_key(ids)
        counts = await self.projects.open_findings_by_severity(ids)
        out = []
        for p in projects:
            item = self._out(p, ctx.membership.role, has_api_key=p.id in with_keys)
            found = counts.get(p.id, {}) if p.id else {}
            item.open_by_severity = {s: found.get(s.value, 0) for s in Severity}
            out.append(item)
        return out

    async def describe(self, ctx: ProjectContext) -> ProjectOut:
        has_key = await self.api_keys.get_active_for_project(ctx.project_id) is not None
        return self._out(ctx.project, ctx.org.membership.role, has_api_key=has_key)

    async def update(self, ctx: ProjectContext, data: ProjectUpdateIn) -> ProjectOut:
        ctx.org.require_admin()
        old_name, old_description = ctx.project.name, ctx.project.description
        if data.name is not None:
            ctx.project.name = data.name
            ctx.project.name_key = data.name.casefold()
        if "description" in data.model_fields_set:
            ctx.project.description = data.description or None
        await self.projects.save(ctx.project)
        renamed = old_name != ctx.project.name
        if renamed or old_description != ctx.project.description:
            await audit(
                AuditAction.PROJECT_UPDATED,
                org_id=ctx.project.org_id,
                actor_id=ctx.org.user_id,
                project_id=ctx.project_id,
                project=ctx.project.name,
                old_name=old_name if renamed else None,
                description_changed=old_description != ctx.project.description,
            )
        return await self.describe(ctx)

    async def delete(self, ctx: ProjectContext, data: ProjectDeleteIn) -> None:
        """Admins only. Deletes the project with its key, findings, scans, trend and export
        records (plan B4). Members of the organization stay; the audit entry is kept."""
        ctx.org.require_admin()
        if data.confirm_name.casefold() != ctx.project.name.casefold():
            raise UnprocessableError(
                "Type the project's name to confirm.", code="confirm_name_mismatch"
            )
        counts = await self.projects.delete_with_data(ctx.project_id)
        logger.info("project %s deleted: %s", ctx.project_id, counts)
        await audit(
            AuditAction.PROJECT_DELETED,
            org_id=ctx.project.org_id,
            actor_id=ctx.org.user_id,
            project_id=ctx.project_id,
            project=ctx.project.name,
            findings=counts["findings"],
            scans=counts["scans"],
        )

    @staticmethod
    def _out(project: Project, role: Role, *, has_api_key: bool) -> ProjectOut:
        assert project.id is not None  # noqa: S101
        return ProjectOut(
            id=project.id,
            org_id=project.org_id,
            name=project.name,
            description=project.description,
            created_at=project.created_at,
            last_scan_at=project.last_scan_at,
            has_api_key=has_api_key,
            my_role=role,
        )
