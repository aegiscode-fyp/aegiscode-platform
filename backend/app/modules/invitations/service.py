"""Invitations: an admin invites an email address; its owner accepts after signing in.

Rules:
* Only admins invite, and only once their own email is verified: the platform's mail server
  must not become a tool for throwaway accounts to send mail to strangers.
* The link is a single-use secret (stored hashed) that expires after 7 days.
* Accepting requires being signed in with exactly the invited address, so a forwarded or
  leaked link cannot be used by someone else.
* Opening the link proves ownership of the inbox, so accepting also verifies the email.
"""

import builtins
import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import timedelta

from beanie import PydanticObjectId

from app.api.access import OrgContext
from app.core.config import Settings
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError, UnprocessableError
from app.core.security import generate_token, sha256_hex
from app.modules.audit.models import AuditAction
from app.modules.audit.service import record as audit
from app.modules.email import templates
from app.modules.email.mailer import OutgoingEmail
from app.modules.invitations.models import Invitation
from app.modules.invitations.repository import InvitationRepository
from app.modules.invitations.schemas import (
    CandidateStatus,
    InvitationAcceptOut,
    InvitationOut,
    InvitationPreviewOut,
    MemberCandidateOut,
    MyInvitationOut,
)
from app.modules.organizations.models import Membership
from app.modules.organizations.repository import MembershipRepository, OrganizationRepository
from app.modules.organizations.service import MAX_MEMBERS_PER_ORG, ensure_may_hold_role
from app.modules.projects.repository import ProjectRepository
from app.modules.users.models import User
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import UserSummary
from app.shared.enums import Role
from app.shared.time import utcnow

logger = logging.getLogger("aegiscode.invitations")

INVITATION_TTL = timedelta(days=7)
MAX_OPEN_INVITATIONS_PER_ORG = 100
MEMBER_SEARCH_LIMIT = 8
INVALID_INVITATION = "This invitation is invalid, was revoked or has expired. Ask for a new one."


@dataclass(frozen=True, slots=True)
class CreatedInvitation:
    invitation: InvitationOut
    email: OutgoingEmail  # sent by the caller in the background


class InvitationService:
    def __init__(
        self,
        settings: Settings,
        invitations: InvitationRepository,
        orgs: OrganizationRepository,
        memberships: MembershipRepository,
        users: UserRepository,
    ) -> None:
        self.settings = settings
        self.invitations = invitations
        self.orgs = orgs
        self.memberships = memberships
        self.users = users
        self.projects = ProjectRepository()

    # ------------------------------------------------------------ admin side
    async def search_candidates(self, ctx: OrgContext, query: str) -> list[MemberCandidateOut]:
        """Accounts an admin may invite, GitHub "add collaborator" style. Admins only."""
        ctx.require_admin()
        users = await self.users.search(query, MEMBER_SEARCH_LIMIT)
        if not users:
            return []
        member_ids = await self.memberships.member_ids(ctx.org_id, [u.id for u in users if u.id])
        invited = {i.email for i in await self.invitations.list_for_org(ctx.org_id)}
        exact = query.strip().lower()
        results = []
        for user in users:
            assert user.id is not None  # noqa: S101
            status = (
                CandidateStatus.MEMBER
                if user.id in member_ids
                else CandidateStatus.INVITED
                if user.email in invited
                else CandidateStatus.AVAILABLE
            )
            results.append(
                MemberCandidateOut(
                    id=user.id,
                    name=user.name,
                    avatar_url=user.avatar_url,
                    email_hint=user.email if user.email == exact else mask_email(user.email),
                    status=status,
                )
            )
        return results

    async def account(self, user_id: PydanticObjectId) -> User:
        user = await self.users.get(user_id)
        if user is None:
            raise NotFoundError("Account not found.")
        return user

    async def create(
        self, ctx: OrgContext, email: str, role: Role, invitee: User | None = None
    ) -> CreatedInvitation:
        ctx.require_admin()
        if not self.settings.email_enabled:
            raise UnprocessableError(
                "Email sending is not set up on this server.", code="email_disabled"
            )
        if not ctx.user.email_verified:
            raise UnprocessableError(
                "Verify your own email address before inviting people.",
                code="inviter_unverified",
            )
        email = email.lower()
        existing = await self.users.get_by_email(email)
        if (
            existing is not None
            and existing.id is not None
            and await self.memberships.get(ctx.org_id, existing.id) is not None
        ):
            raise ConflictError(
                "This person is already a member of the organization.", code="already_member"
            )
        if await self.memberships.count_for_org(ctx.org_id) >= MAX_MEMBERS_PER_ORG:
            raise ConflictError("This organization has reached its member limit.")
        if await self.invitations.count_for_org(ctx.org_id) >= MAX_OPEN_INVITATIONS_PER_ORG:
            raise ConflictError(
                "Too many open invitations. Revoke some or wait for them to be accepted.",
                code="invitation_limit",
            )

        token = generate_token()
        invitation = await self.invitations.replace(
            Invitation(
                org_id=ctx.org_id,
                email=email,
                role=role,
                token_hash=sha256_hex(token),
                invited_by=ctx.user_id,
                invitee_id=invitee.id if invitee is not None else None,
                expires_at=utcnow() + INVITATION_TTL,
            )
        )
        logger.info("invitation %s created in org %s", invitation.id, ctx.org_id)
        await audit(
            AuditAction.INVITATION_CREATED,
            org_id=ctx.org_id,
            actor_id=ctx.user_id,
            email=mask_email(email) if invitee is not None else email,
            role=role.value,
        )
        message = templates.invitation(
            self.settings,
            to=email,
            inviter_name=ctx.user.name,
            org_name=ctx.org.name,
            role=role,
            token=token,
            ttl_days=INVITATION_TTL.days,
        )
        return CreatedInvitation(self._out(invitation, ctx.user, invitee), message)

    async def list(self, ctx: OrgContext) -> list[InvitationOut]:
        ctx.require_admin()  # pending addresses are not shown to viewers
        invitations = await self.invitations.list_for_org(ctx.org_id)
        people = await self.users.get_many(
            {i.invited_by for i in invitations}
            | {i.invitee_id for i in invitations if i.invitee_id}
        )
        return [
            self._out(
                i, people.get(i.invited_by), people.get(i.invitee_id) if i.invitee_id else None
            )
            for i in invitations
        ]

    async def revoke(self, ctx: OrgContext, invitation_id: PydanticObjectId) -> None:
        ctx.require_admin()
        invitation = await self.invitations.get(invitation_id, ctx.org_id)
        if invitation is None:
            raise NotFoundError("Invitation not found.")
        await self.invitations.delete(invitation)
        logger.info("invitation %s revoked in org %s", invitation_id, ctx.org_id)
        await audit(
            AuditAction.INVITATION_REVOKED,
            org_id=ctx.org_id,
            actor_id=ctx.user_id,
            email=invitation.email,
            role=invitation.role.value,
        )

    # ------------------------------------------------------------ invited person
    async def preview(self, token: str) -> InvitationPreviewOut:
        invitation = await self.invitations.find_valid(token)
        org = await self.orgs.get(invitation.org_id) if invitation else None
        if invitation is None or org is None or org.id is None:
            raise UnprocessableError(INVALID_INVITATION, code="invalid_link")
        inviter = await self.users.get(invitation.invited_by)
        projects = await self.projects.count_by_org([org.id])
        return InvitationPreviewOut(
            org_name=org.name,
            org_member_count=await self.memberships.count_for_org(org.id),
            org_project_count=projects.get(org.id, 0),
            inviter_name=inviter.name if inviter else "An admin",
            inviter_avatar_url=inviter.avatar_url if inviter else None,
            role=invitation.role,
            email=invitation.email,
            invited_at=invitation.created_at,
            expires_at=invitation.expires_at,
        )

    async def accept(self, user: User, token: str) -> InvitationAcceptOut:
        invitation = await self.invitations.find_valid(token)
        if invitation is None:
            raise UnprocessableError(INVALID_INVITATION, code="invalid_link")
        if user.email != invitation.email:
            raise ForbiddenError(
                f"This invitation was sent to {invitation.email}. Sign in with that address "
                "to accept it.",
                code="invitation_email_mismatch",
            )
        return await self._join(user, invitation)

    async def decline(self, token: str) -> None:
        """Whoever holds the emailed link may decline it, signed in or not (like GitHub)."""
        invitation = await self.invitations.find_valid(token)
        if invitation is None or not await self.invitations.consume(invitation):
            raise UnprocessableError(INVALID_INVITATION, code="invalid_link")
        await self._record_declined(invitation)

    # ------------------------------------------------------------ in the app, by id
    async def list_mine(self, user: User) -> Sequence[MyInvitationOut]:
        if not user.email_verified:  # only a proven address may see what was sent to it
            return []
        invitations = await self.invitations.list_for_email(user.email)
        orgs = {o.id: o for o in await self.orgs.get_many([i.org_id for i in invitations])}
        inviters = await self.users.get_many({i.invited_by for i in invitations})
        out: builtins.list[MyInvitationOut] = []
        for invitation in invitations:
            org = orgs.get(invitation.org_id)
            if org is None or invitation.id is None:
                continue
            inviter = inviters.get(invitation.invited_by)
            out.append(
                MyInvitationOut(
                    id=invitation.id,
                    org_name=org.name,
                    inviter_name=inviter.name if inviter else "An admin",
                    inviter_avatar_url=inviter.avatar_url if inviter else None,
                    role=invitation.role,
                    invited_at=invitation.created_at,
                    expires_at=invitation.expires_at,
                )
            )
        return out

    async def accept_mine(self, user: User, invitation_id: PydanticObjectId) -> InvitationAcceptOut:
        return await self._join(user, await self._mine(user, invitation_id))

    async def decline_mine(self, user: User, invitation_id: PydanticObjectId) -> None:
        invitation = await self._mine(user, invitation_id)
        if not await self.invitations.consume(invitation):
            raise UnprocessableError(INVALID_INVITATION, code="invalid_link")
        await self._record_declined(invitation)

    async def _mine(self, user: User, invitation_id: PydanticObjectId) -> Invitation:
        invitation = (
            await self.invitations.get_for_email(invitation_id, user.email)
            if user.email_verified
            else None
        )
        if invitation is None:
            raise NotFoundError("Invitation not found.")
        return invitation

    async def _record_declined(self, invitation: Invitation) -> None:
        logger.info("invitation %s declined", invitation.id)
        await audit(
            AuditAction.INVITATION_DECLINED,
            org_id=invitation.org_id,
            actor_id=invitation.invitee_id,
            email=mask_email(invitation.email),
            role=invitation.role.value,
        )

    async def _join(self, user: User, invitation: Invitation) -> InvitationAcceptOut:
        user_id = user.id
        assert user_id is not None  # noqa: S101
        org = await self.orgs.get(invitation.org_id)
        if org is None or org.id is None:
            raise UnprocessableError(INVALID_INVITATION, code="invalid_link")
        if not await self.invitations.consume(invitation):
            raise UnprocessableError(INVALID_INVITATION, code="invalid_link")

        if not user.email_verified:  # the secret link reached this inbox
            user.email_verified = True
            user = await self.users.save(user)

        if await self.memberships.get(org.id, user_id) is not None:
            return InvitationAcceptOut(
                org_id=org.id, org_name=org.name, role=invitation.role, already_member=True
            )
        if await self.memberships.count_for_org(org.id) >= MAX_MEMBERS_PER_ORG:
            raise ConflictError("This organization has reached its member limit.")
        ensure_may_hold_role(user, invitation.role)
        await self.memberships.create(
            Membership(
                org_id=org.id, user_id=user_id, role=invitation.role, added_by=invitation.invited_by
            )
        )
        logger.info("user %s joined org %s by invitation", user.id, org.id)
        await audit(
            AuditAction.INVITATION_ACCEPTED,
            org_id=org.id,
            actor_id=user_id,
            member=user.name,
            member_email=user.email,
            role=invitation.role.value,
        )
        return InvitationAcceptOut(
            org_id=org.id, org_name=org.name, role=invitation.role, already_member=False
        )

    # ------------------------------------------------------------ mapping
    @staticmethod
    def _out(
        invitation: Invitation, inviter: User | None, invitee: User | None = None
    ) -> InvitationOut:
        assert invitation.id is not None  # noqa: S101
        summary = None
        if inviter is not None and inviter.id is not None:
            summary = UserSummary(
                id=inviter.id,
                email=inviter.email,
                name=inviter.name,
                avatar_url=inviter.avatar_url,
                email_verified=inviter.email_verified,
            )
        hidden = invitation.invitee_id is not None
        return InvitationOut(
            id=invitation.id,
            email=mask_email(invitation.email) if hidden else invitation.email,
            invitee_id=invitation.invitee_id,
            invitee_name=invitee.name if hidden and invitee is not None else None,
            role=invitation.role,
            invited_by=summary,
            created_at=invitation.created_at,
            expires_at=invitation.expires_at,
        )


def mask_email(email: str) -> str:
    """`tayyab@gmail.com` -> `ta•••@gmail.com`: enough to tell people apart, not to harvest."""
    local, _, domain = email.partition("@")
    keep = 1 if len(local) <= 3 else 2
    return f"{local[:keep]}•••@{domain}"
