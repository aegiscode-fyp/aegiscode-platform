from datetime import datetime

from pydantic import EmailStr, Field

from app.modules.auth.schemas import LinkToken
from app.modules.users.schemas import UserSummary
from app.shared.enums import Role
from app.shared.schemas import ApiModel, InputModel, ObjectIdStr


class InvitationCreateIn(InputModel):
    email: EmailStr = Field(max_length=254)
    role: Role = Role.VIEWER


class InvitationTokenIn(InputModel):
    token: LinkToken


class InvitationOut(ApiModel):
    id: ObjectIdStr
    email: str
    role: Role
    invited_by: UserSummary | None
    created_at: datetime
    expires_at: datetime


class InvitationPreviewOut(ApiModel):
    """What the invited person sees before accepting (they hold the secret link)."""

    org_name: str
    inviter_name: str
    role: Role
    email: str
    expires_at: datetime


class InvitationAcceptOut(ApiModel):
    org_id: ObjectIdStr
    org_name: str
    role: Role
    already_member: bool
