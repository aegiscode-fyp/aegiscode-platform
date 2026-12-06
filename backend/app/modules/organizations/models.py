from datetime import datetime

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel

from app.shared.enums import Role
from app.shared.time import utcnow


def org_name_key(name: str) -> str:
    """What makes two organization names "the same": case and spacing are ignored."""
    return " ".join(name.split()).casefold()


class Organization(Document):
    name: str
    # org_name_key(name), unique: no two organizations may share a name (like GitHub).
    name_key: str | None = None
    created_by: PydanticObjectId
    created_at: datetime = Field(default_factory=utcnow)

    class Settings:
        name = "organizations"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel(
                "name_key",
                unique=True,
                name="name_key_unique",
                partialFilterExpression={"name_key": {"$type": "string"}},
            ),
        ]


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
