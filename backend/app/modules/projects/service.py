"""Projects inside an organization. Each project later gets one ingest API key."""

from app.api.access import OrgContext, ProjectContext
from app.core.exceptions import ConflictError
from app.modules.api_keys.repository import ApiKeyRepository
from app.modules.projects.models import Project
from app.modules.projects.repository import ProjectRepository
from app.modules.projects.schemas import ProjectCreateIn, ProjectOut, ProjectUpdateIn
from app.shared.enums import Role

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
        return self._out(project, ctx.membership.role, has_api_key=False)

    async def list_for_org(self, ctx: OrgContext) -> list[ProjectOut]:
        projects = await self.projects.list_for_org(ctx.org_id)
        with_keys = await self.api_keys.projects_with_active_key([p.id for p in projects if p.id])
        return [self._out(p, ctx.membership.role, has_api_key=p.id in with_keys) for p in projects]

    async def describe(self, ctx: ProjectContext) -> ProjectOut:
        has_key = await self.api_keys.get_active_for_project(ctx.project_id) is not None
        return self._out(ctx.project, ctx.org.membership.role, has_api_key=has_key)

    async def update(self, ctx: ProjectContext, data: ProjectUpdateIn) -> ProjectOut:
        ctx.org.require_admin()
        if data.name is not None:
            ctx.project.name = data.name
            ctx.project.name_key = data.name.casefold()
        if "description" in data.model_fields_set:
            ctx.project.description = data.description or None
        await self.projects.save(ctx.project)
        return await self.describe(ctx)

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
