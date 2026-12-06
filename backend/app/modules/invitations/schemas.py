from datetime import datetime
from enum import StrEnum
from typing import Annotated, Self

from beanie import PydanticObjectId
from pydantic import EmailStr, Field, StringConstraints, model_validator

from app.modules.auth.schemas import LinkToken
from app.modules.users.schemas import UserSummary
from app.shared.enums import Role
from app.shared.schemas import ApiModel, InputModel, ObjectIdStr


class InvitationCreateIn(InputModel):
    """Invite by email address, or by picking an account from the member search."""

    email: EmailStr | None = Field(default=None, max_length=254)
    user_id: PydanticObjectId | None = None
    role: Role = Role.VIEWER

    @model_validator(mode="after")
    def _exactly_one_target(self) -> Self:
        if (self.email is None) == (self.user_id is None):
            raise ValueError("Give either an email address or an account, not both.")
        return self


MemberSearchQuery = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)
]


class CandidateStatus(StrEnum):
    AVAILABLE = "available"
    MEMBER = "member"  # already in the organization
    INVITED = "invited"  # an invitation is waiting


class MemberCandidateOut(ApiModel):
    """An account found by the member search. The email is partly hidden (`ta•••@gmail.com`)
    unless the admin typed that exact address."""

    id: ObjectIdStr
    name: str
    avatar_url: str | None
    email_hint: str
    status: CandidateStatus


class InvitationTokenIn(InputModel):
    token: LinkToken


class InvitationOut(ApiModel):
    id: ObjectIdStr
    email: str  # partly hidden (`sa•••@example.com`) when the person was picked from the search
    role: Role
    invitee_id: ObjectIdStr | None = None  # set for picked accounts; resend with it
    invitee_name: str | None = None
    invited_by: UserSummary | None
    created_at: datetime
    expires_at: datetime


class InvitationPreviewOut(ApiModel):
    """What the invited person sees before accepting (they hold the secret link)."""

    org_name: str
    org_member_count: int
    org_project_count: int
    inviter_name: str
    inviter_avatar_url: str | None = None
    role: Role
    email: str
    invited_at: datetime
    expires_at: datetime


class MyInvitationOut(ApiModel):
    """An open invitation to the signed-in person's (verified) address, as on GitHub."""

    id: ObjectIdStr
    org_name: str
    inviter_name: str
    inviter_avatar_url: str | None = None
    role: Role
    invited_at: datetime
    expires_at: datetime


class InvitationAcceptOut(ApiModel):
    org_id: ObjectIdStr
    org_name: str
    role: Role
    already_member: bool
