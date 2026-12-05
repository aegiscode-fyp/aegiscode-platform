"""Invitations: an admin invites an email address; its owner accepts after signing in.

Rules:
* Only admins invite, and only once their own email is verified: the platform's mail server
  must not become a tool for throwaway accounts to send mail to strangers.
* The link is a single-use secret (stored hashed) that expires after 7 days.
* Accepting requires being signed in with exactly the invited address, so a forwarded or
  leaked link cannot be used by someone else.
* Opening the link proves ownership of the inbox, so accepting also verifies the email.
"""

import logging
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
    InvitationAcceptOut,
    InvitationOut,
    InvitationPreviewOut,
)
from app.modules.organizations.models import Membership
from app.modules.organizations.repository import MembershipRepository, OrganizationRepository
from app.modules.organizations.service import MAX_MEMBERS_PER_ORG, ensure_may_hold_role
from app.modules.users.models import User
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import UserSummary
from app.shared.enums import Role
from app.shared.time import utcnow

logger = logging.getLogger("aegiscode.invitations")

INVITATION_TTL = timedelta(days=7)
MAX_OPEN_INVITATIONS_PER_ORG = 100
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

    # ------------------------------------------------------------ admin side
    async def create(self, ctx: OrgContext, email: str, role: Role) -> CreatedInvitation:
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
                expires_at=utcnow() + INVITATION_TTL,
            )
        )
        logger.info("invitation %s created in org %s", invitation.id, ctx.org_id)
        await audit(
            AuditAction.INVITATION_CREATED,
            org_id=ctx.org_id,
            actor_id=ctx.user_id,
            email=email,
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
        return CreatedInvitation(self._out(invitation, ctx.user), message)

    async def list(self, ctx: OrgContext) -> list[InvitationOut]:
        ctx.require_admin()  # pending addresses are not shown to viewers
        invitations = await self.invitations.list_for_org(ctx.org_id)
        inviters = await self.users.get_many({i.invited_by for i in invitations})
        return [self._out(i, inviters.get(i.invited_by)) for i in invitations]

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
        if invitation is None or org is None:
            raise UnprocessableError(INVALID_INVITATION, code="invalid_link")
        inviter = await self.users.get(invitation.invited_by)
        return InvitationPreviewOut(
            org_name=org.name,
            inviter_name=inviter.name if inviter else "An admin",
            role=invitation.role,
            email=invitation.email,
            expires_at=invitation.expires_at,
        )

    async def accept(self, user: User, token: str) -> InvitationAcceptOut:
        user_id = user.id
        assert user_id is not None  # noqa: S101
        invitation = await self.invitations.find_valid(token)
        org = await self.orgs.get(invitation.org_id) if invitation else None
        if invitation is None or org is None or org.id is None:
            raise UnprocessableError(INVALID_INVITATION, code="invalid_link")
        if user.email != invitation.email:
            raise ForbiddenError(
                f"This invitation was sent to {invitation.email}. Sign in with that address "
                "to accept it.",
                code="invitation_email_mismatch",
            )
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
    def _out(invitation: Invitation, inviter: User | None) -> InvitationOut:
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
        return InvitationOut(
            id=invitation.id,
            email=invitation.email,
            role=invitation.role,
            invited_by=summary,
            created_at=invitation.created_at,
            expires_at=invitation.expires_at,
        )
