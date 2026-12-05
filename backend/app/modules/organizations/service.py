"""Organizations and memberships (SRS 2.6.3.4 Admin, 2.6.3.5 Viewer; DFD process 8.0)."""

import logging

from beanie import PydanticObjectId

from app.api.access import OrgContext
from app.core.exceptions import ConflictError, NotFoundError, UnprocessableError
from app.modules.audit.models import AuditAction
from app.modules.audit.service import record as audit
from app.modules.organizations.models import Membership, Organization
from app.modules.organizations.repository import MembershipRepository, OrganizationRepository
from app.modules.organizations.schemas import MemberOut, OrganizationOut
from app.modules.projects.repository import ProjectRepository
from app.modules.users.models import User
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import UserSummary
from app.shared.enums import Role

logger = logging.getLogger("aegiscode.orgs")

MAX_ORGS_PER_USER = 50
MAX_MEMBERS_PER_ORG = 500

UNVERIFIED_ADMIN_MESSAGE = (
    "Only accounts with a verified email can be admins. This person's email is not verified "
    "yet: add them as a viewer, or ask them to sign in with Google once to verify it."
)


def ensure_may_hold_role(user: User, role: Role) -> None:
    """Admin rights require a proven email address.

    Password sign-up does not prove ownership of the address yet, so anyone could register a
    colleague's email before they do. Such an account must never be handed control of an org.
    """
    if role == Role.ADMIN and not user.email_verified:
        raise UnprocessableError(UNVERIFIED_ADMIN_MESSAGE, code="email_unverified")


class OrganizationService:
    def __init__(
        self,
        orgs: OrganizationRepository,
        memberships: MembershipRepository,
        users: UserRepository,
        projects: ProjectRepository,
    ) -> None:
        self.orgs = orgs
        self.memberships = memberships
        self.users = users
        self.projects = projects

    # ------------------------------------------------------------ organizations
    async def create(self, user: User, name: str) -> OrganizationOut:
        assert user.id is not None  # noqa: S101
        if len(await self.memberships.list_for_user(user.id)) >= MAX_ORGS_PER_USER:
            raise ConflictError("You have reached the organization limit.", code="org_limit")
        org = await self.orgs.create(Organization(name=name, created_by=user.id))
        assert org.id is not None  # noqa: S101
        try:
            # The creator becomes the organization's first Admin.
            await self.memberships.create(
                Membership(org_id=org.id, user_id=user.id, role=Role.ADMIN, added_by=user.id)
            )
        except Exception:
            await org.delete()  # compensate: never leave an organization without an admin
            raise
        logger.info("organization %s created by %s", org.id, user.id)
        return self._org_out(org, Role.ADMIN, member_count=1, project_count=0)

    async def list_for_user(self, user: User) -> list[OrganizationOut]:
        assert user.id is not None  # noqa: S101
        memberships = await self.memberships.list_for_user(user.id)
        org_ids = [m.org_id for m in memberships]
        orgs = {o.id: o for o in await self.orgs.get_many(org_ids)}
        project_counts = await self.projects.count_by_org(org_ids)
        result = []
        for membership in memberships:
            org = orgs.get(membership.org_id)
            if org is None:
                continue
            result.append(
                self._org_out(
                    org,
                    membership.role,
                    member_count=await self.memberships.count_for_org(membership.org_id),
                    project_count=project_counts.get(membership.org_id, 0),
                )
            )
        return result

    async def describe(self, ctx: OrgContext) -> OrganizationOut:
        return self._org_out(
            ctx.org,
            ctx.membership.role,
            member_count=await self.memberships.count_for_org(ctx.org_id),
            project_count=(await self.projects.count_by_org([ctx.org_id])).get(ctx.org_id, 0),
        )

    async def rename(self, ctx: OrgContext, name: str) -> OrganizationOut:
        ctx.require_admin()
        previous = ctx.org.name
        ctx.org.name = name
        await self.orgs.save(ctx.org)
        if previous != name:
            await audit(
                AuditAction.ORG_RENAMED,
                org_id=ctx.org_id,
                actor_id=ctx.user_id,
                old_name=previous,
                new_name=name,
            )
        return await self.describe(ctx)

    # ------------------------------------------------------------ members
    async def list_members(self, ctx: OrgContext) -> list[MemberOut]:
        memberships = await self.memberships.list_for_org(ctx.org_id)
        users = await self.users.get_many(m.user_id for m in memberships)
        return [
            self._member_out(m, users[m.user_id], ctx.user_id)
            for m in memberships
            if m.user_id in users
        ]

    async def add_member(self, ctx: OrgContext, email: str, role: Role) -> MemberOut:
        ctx.require_admin()
        if await self.memberships.count_for_org(ctx.org_id) >= MAX_MEMBERS_PER_ORG:
            raise ConflictError("This organization has reached its member limit.")
        user = await self.users.get_by_email(email)
        if user is None or user.id is None:
            raise NotFoundError(
                "No AegisCode account uses this email yet. Invite them by email instead.",
                code="user_not_found",
            )
        ensure_may_hold_role(user, role)
        membership = await self.memberships.create(
            Membership(org_id=ctx.org_id, user_id=user.id, role=role, added_by=ctx.user_id)
        )
        logger.info("user %s added to org %s as %s", user.id, ctx.org_id, role)
        await audit(
            AuditAction.MEMBER_ADDED,
            org_id=ctx.org_id,
            actor_id=ctx.user_id,
            member=user.name,
            member_email=user.email,
            role=role.value,
        )
        return self._member_out(membership, user, ctx.user_id)

    async def change_role(
        self, ctx: OrgContext, member_user_id: PydanticObjectId, role: Role
    ) -> MemberOut:
        ctx.require_admin()
        membership = await self._get_member(ctx, member_user_id)
        if membership.role == role:
            user = await self.users.get(member_user_id)
            assert user is not None  # noqa: S101
            return self._member_out(membership, user, ctx.user_id)
        user = await self.users.get(member_user_id)
        assert user is not None  # noqa: S101
        ensure_may_hold_role(user, role)
        previous = membership.role
        await self.memberships.set_role(membership, role)
        if previous == Role.ADMIN and await self.memberships.count_admins(ctx.org_id) == 0:
            # Re-check after the write so two admins demoting each other at once still leaves one.
            await self.memberships.set_role(membership, Role.ADMIN)
            raise ConflictError("An organization needs at least one admin.", code="last_admin")
        await audit(
            AuditAction.MEMBER_ROLE_CHANGED,
            org_id=ctx.org_id,
            actor_id=ctx.user_id,
            member=user.name,
            member_email=user.email,
            old_role=previous.value,
            new_role=role.value,
        )
        return self._member_out(membership, user, ctx.user_id)

    async def remove_member(self, ctx: OrgContext, member_user_id: PydanticObjectId) -> None:
        leaving_self = member_user_id == ctx.user_id
        if not leaving_self:
            ctx.require_admin()  # anyone may leave; only admins remove others
        membership = await self._get_member(ctx, member_user_id)
        if membership.role == Role.ADMIN and await self.memberships.count_admins(ctx.org_id) <= 1:
            raise ConflictError(
                "An organization needs at least one admin. Make someone else admin first.",
                code="last_admin",
            )
        await self.memberships.delete(membership)
        if membership.role == Role.ADMIN and await self.memberships.count_admins(ctx.org_id) == 0:
            # Two admins removed each other at the same moment: undo this removal.
            await self.memberships.create(
                Membership(
                    org_id=membership.org_id,
                    user_id=membership.user_id,
                    role=membership.role,
                    added_by=membership.added_by,
                    created_at=membership.created_at,
                )
            )
            raise ConflictError("An organization needs at least one admin.", code="last_admin")
        logger.info("user %s removed from org %s", member_user_id, ctx.org_id)
        removed = await self.users.get(member_user_id)
        await audit(
            AuditAction.MEMBER_LEFT if leaving_self else AuditAction.MEMBER_REMOVED,
            org_id=ctx.org_id,
            actor_id=ctx.user_id,
            member=removed.name if removed else None,
            member_email=removed.email if removed else None,
            role=membership.role.value,
        )

    async def _get_member(self, ctx: OrgContext, user_id: PydanticObjectId) -> Membership:
        membership = await self.memberships.get(ctx.org_id, user_id)
        if membership is None:
            raise NotFoundError("Member not found.")
        return membership

    # ------------------------------------------------------------ mapping
    @staticmethod
    def _org_out(
        org: Organization, role: Role, *, member_count: int, project_count: int
    ) -> OrganizationOut:
        assert org.id is not None  # noqa: S101
        return OrganizationOut(
            id=org.id,
            name=org.name,
            created_at=org.created_at,
            my_role=role,
            member_count=member_count,
            project_count=project_count,
        )

    @staticmethod
    def _member_out(membership: Membership, user: User, me: PydanticObjectId) -> MemberOut:
        assert user.id is not None  # noqa: S101
        return MemberOut(
            user=UserSummary(
                id=user.id,
                email=user.email,
                name=user.name,
                avatar_url=user.avatar_url,
                email_verified=user.email_verified,
            ),
            role=membership.role,
            joined_at=membership.created_at,
            is_you=user.id == me,
        )
