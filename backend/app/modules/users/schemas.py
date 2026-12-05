from datetime import datetime

from app.modules.users.models import User
from app.shared.schemas import ApiModel, ObjectIdStr


class UserOut(ApiModel):
    id: ObjectIdStr
    email: str
    name: str
    avatar_url: str | None
    email_verified: bool
    has_password: bool
    google_linked: bool
    github_linked: bool
    created_at: datetime

    @classmethod
    def from_user(cls, user: User) -> UserOut:
        assert user.id is not None  # noqa: S101 - persisted documents always have an id
        return cls(
            id=user.id,
            email=user.email,
            name=user.name,
            avatar_url=user.avatar_url,
            email_verified=user.email_verified,
            has_password=user.password_hash is not None,
            google_linked=user.google_sub is not None,
            github_linked=user.github_id is not None,
            created_at=user.created_at,
        )


class UserSummary(ApiModel):
    """Public profile shown to other members of an organization."""

    id: ObjectIdStr
    email: str
    name: str
    avatar_url: str | None
    # False for password sign-ups until email verification exists: shown to admins so they can
    # tell whether the address was proven by its owner.
    email_verified: bool
