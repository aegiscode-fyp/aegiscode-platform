from datetime import datetime

from beanie import Document
from pydantic import Field
from pymongo import IndexModel

from app.shared.time import utcnow


class User(Document):
    """A person who can sign in to the dashboard (SRS: DashboardUser)."""

    email: str  # always stored lower-cased
    name: str
    password_hash: str | None = None  # None for Google- or GitHub-only accounts
    google_sub: str | None = None  # Google's stable account id, set once Google is linked
    github_id: str | None = None  # GitHub's numeric account id, set once GitHub is linked
    email_verified: bool = False
    avatar_url: str | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    password_changed_at: datetime | None = None

    class Settings:
        name = "users"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel("email", unique=True, name="email_unique"),
            IndexModel(
                "google_sub",
                unique=True,
                name="google_sub_unique",
                partialFilterExpression={"google_sub": {"$type": "string"}},
            ),
            IndexModel(
                "github_id",
                unique=True,
                name="github_id_unique",
                partialFilterExpression={"github_id": {"$type": "string"}},
            ),
        ]
