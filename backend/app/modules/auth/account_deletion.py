"""Deleting your own account permanently (like GitHub's "Delete your account").

Rules:
* You confirm by typing your email address, and with your password if the account has one.
* An organization you are the only admin of, but that has other members, blocks the deletion:
  make someone else an admin, or delete the organization, first. Nobody is left with an
  organization that no one can manage.
* An organization where you are the only member is deleted with everything in it.
* From every other organization you simply leave (shown in its activity log).
* Then your sessions, email links, invitations sent to your address and the account itself are
  removed. What you did inside organizations that live on (findings you triaged, activity
  entries) stays with them, shown without your account.
"""

import logging
from dataclasses import dataclass, field

from app.core.exceptions import ConflictError, UnauthorizedError, UnprocessableError
from app.core.security import verify_password
from app.modules.audit.models import AuditAction
from app.modules.audit.service import record as audit
from app.modules.auth.models import Session
from app.modules.auth.repository import EmailTokenRepository
from app.modules.invitations.models import Invitation
from app.modules.organizations.models import Organization
from app.modules.organizations.repository import MembershipRepository, OrganizationRepository
from app.modules.organizations.service import OrganizationService
from app.modules.projects.repository import ProjectRepository
from app.modules.users.models import User
from app.modules.users.repository import UserRepository
from app.shared.enums import Role

logger = logging.getLogger("aegiscode.auth")


@dataclass
class DeletionPlan:
    blocked_by: list[Organization] = field(default_factory=list)  # you are the only admin
    deletes: list[Organization] = field(default_factory=list)  # you are the only member
    leaves: list[Organization] = field(default_factory=list)


class AccountDeletionService:
    def __init__(self) -> None:
        self.users = UserRepository()
        self.memberships = MembershipRepository()
        self.orgs = OrganizationRepository()
        self.tokens = EmailTokenRepository()
        self.org_service = OrganizationService(
            self.orgs, self.memberships, self.users, ProjectRepository()
        )

    async def plan(self, user: User) -> DeletionPlan:
        assert user.id is not None  # noqa: S101
        plan = DeletionPlan()
        memberships = await self.memberships.list_for_user(user.id)
        orgs = {o.id: o for o in await self.orgs.get_many([m.org_id for m in memberships])}
        for membership in memberships:
            org = orgs.get(membership.org_id)
            if org is None:
                continue
            if await self.memberships.count_for_org(membership.org_id) == 1:
                plan.deletes.append(org)
            elif (
                membership.role == Role.ADMIN
                and await self.memberships.count_admins(membership.org_id) == 1
            ):
                plan.blocked_by.append(org)
            else:
                plan.leaves.append(org)
        return plan

    async def delete(self, user: User, *, confirm_email: str, password: str | None) -> None:
        assert user.id is not None  # noqa: S101
        if confirm_email.strip().lower() != user.email:
            raise UnprocessableError(
                "Type your email address to confirm.", code="confirm_email_mismatch"
            )
        if user.password_hash is not None:
            valid, _ = verify_password(password or "", user.password_hash)
            if not valid:
                raise UnauthorizedError("Your password is not correct.", code="invalid_password")

        plan = await self.plan(user)
        if plan.blocked_by:
            names = ", ".join(f"“{o.name}”" for o in plan.blocked_by)
            raise ConflictError(
                f"You are the only admin of {names}. Make someone else an admin, or delete "
                "the organization, before deleting your account.",
                code="sole_admin",
            )

        # Sign out everywhere first, so nothing can act as this account while it is removed.
        await Session.get_pymongo_collection().delete_many({"user_id": user.id})
        for org in plan.deletes:
            assert org.id is not None  # noqa: S101
            await self.org_service.purge(org.id)
        for org in plan.leaves:
            await self._leave(org, user)
        await self.tokens.delete_for_user(user.id)
        await Invitation.get_pymongo_collection().delete_many({"email": user.email})
        await User.get_pymongo_collection().delete_one({"_id": user.id})
        logger.warning(
            "account %s deleted: %d orgs deleted, %d left",
            user.id,
            len(plan.deletes),
            len(plan.leaves),
        )

    async def _leave(self, org: Organization, user: User) -> None:
        assert org.id is not None  # noqa: S101
        assert user.id is not None  # noqa: S101
        membership = await self.memberships.get(org.id, user.id)
        if membership is None:
            return
        await self.memberships.delete(membership)
        await audit(
            AuditAction.MEMBER_LEFT,
            org_id=org.id,
            actor_id=user.id,
            member=user.name,
            role=membership.role.value,
            reason="account_deleted",
        )
