from datetime import datetime

from pydantic import EmailStr, Field

from app.modules.users.schemas import UserSummary
from app.shared.enums import Role
from app.shared.schemas import ApiModel, InputModel, Name, ObjectIdStr


class OrganizationCreateIn(InputModel):
    name: Name


class OrganizationUpdateIn(InputModel):
    name: Name


class OrganizationDeleteIn(InputModel):
    confirm_name: str = Field(min_length=1, max_length=100)


class OrganizationOut(ApiModel):
    id: ObjectIdStr
    name: str
    created_at: datetime
    my_role: Role
    member_count: int
    project_count: int
    is_owner: bool = False  # you created it
    # Only the creator may delete it; if the creator has left, any admin may.
    can_delete: bool = False


class MemberAddIn(InputModel):
    email: EmailStr = Field(max_length=254)
    role: Role = Role.VIEWER


class MemberRoleIn(InputModel):
    role: Role


class MemberOut(ApiModel):
    user: UserSummary
    role: Role
    joined_at: datetime
    is_you: bool
