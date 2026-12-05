"""Authorization guards (the only place that decides who may touch which tenant data).

* Not a member of the organization  -> 404 (the organization's existence is not revealed)
* Member, but the action needs Admin -> 403
Every org/project/finding route resolves its resource through one of these dependencies,
which is what prevents IDOR (reading another tenant's data by guessing ids). See NFR-06.
"""

from dataclasses import dataclass
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import Depends

from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.request_context import bind
from app.modules.auth.dependencies import CurrentUser
from app.modules.organizations.models import Membership, Organization
from app.modules.organizations.repository import MembershipRepository, OrganizationRepository
from app.modules.projects.models import Project
from app.modules.projects.repository import ProjectRepository
from app.modules.users.models import User
from app.shared.enums import Role

ADMIN_ONLY = "Only organization admins can do this."


@dataclass(frozen=True, slots=True)
class OrgContext:
    user: User
    org: Organization
    membership: Membership

    @property
    def org_id(self) -> PydanticObjectId:
        assert self.org.id is not None  # noqa: S101
        return self.org.id

    @property
    def user_id(self) -> PydanticObjectId:
        assert self.user.id is not None  # noqa: S101
        return self.user.id

    @property
    def is_admin(self) -> bool:
        return self.membership.role == Role.ADMIN

    def require_admin(self) -> None:
        if not self.is_admin:
            raise ForbiddenError(ADMIN_ONLY, code="admin_required")


@dataclass(frozen=True, slots=True)
class ProjectContext:
    org: OrgContext
    project: Project

    @property
    def project_id(self) -> PydanticObjectId:
        assert self.project.id is not None  # noqa: S101
        return self.project.id


async def load_org_context(org_id: PydanticObjectId, user: User) -> OrgContext:
    assert user.id is not None  # noqa: S101
    membership = await MembershipRepository().get(org_id, user.id)
    org = await OrganizationRepository().get(org_id) if membership else None
    if membership is None or org is None:
        raise NotFoundError("Organization not found.")
    return OrgContext(user=user, org=org, membership=membership)


async def load_project_context(project_id: PydanticObjectId, user: User) -> ProjectContext:
    project = await ProjectRepository().get(project_id)
    if project is None:
        raise NotFoundError("Project not found.")
    try:
        org = await load_org_context(project.org_id, user)
    except NotFoundError as exc:  # same answer as a missing project: nothing is revealed
        raise NotFoundError("Project not found.") from exc
    bind(project_id=project.id)
    return ProjectContext(org=org, project=project)


async def get_org_context(org_id: PydanticObjectId, user: CurrentUser) -> OrgContext:
    return await load_org_context(org_id, user)


async def get_org_admin_context(ctx: Annotated[OrgContext, Depends(get_org_context)]) -> OrgContext:
    ctx.require_admin()
    return ctx


async def get_project_context(project_id: PydanticObjectId, user: CurrentUser) -> ProjectContext:
    return await load_project_context(project_id, user)


async def get_project_admin_context(
    ctx: Annotated[ProjectContext, Depends(get_project_context)],
) -> ProjectContext:
    ctx.org.require_admin()
    return ctx


OrgMember = Annotated[OrgContext, Depends(get_org_context)]
OrgAdmin = Annotated[OrgContext, Depends(get_org_admin_context)]
ProjectMember = Annotated[ProjectContext, Depends(get_project_context)]
ProjectAdmin = Annotated[ProjectContext, Depends(get_project_admin_context)]
