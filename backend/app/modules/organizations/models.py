from datetime import datetime

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel

from app.shared.enums import Role
from app.shared.time import utcnow


class Organization(Document):
    name: str
    created_by: PydanticObjectId
    created_at: datetime = Field(default_factory=utcnow)

    class Settings:
        name = "organizations"


class Membership(Document):
    """Links a user to an organization with a role (SRS: Membership.role)."""

    org_id: PydanticObjectId
    user_id: PydanticObjectId
    role: Role
    created_at: datetime = Field(default_factory=utcnow)
    added_by: PydanticObjectId | None = None

    class Settings:
        name = "memberships"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel([("org_id", 1), ("user_id", 1)], unique=True, name="org_user_unique"),
            IndexModel([("user_id", 1), ("created_at", -1)], name="user_memberships"),
        ]
