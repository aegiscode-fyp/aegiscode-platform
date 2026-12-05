from datetime import datetime
from enum import StrEnum

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel

from app.shared.time import utcnow


class Session(Document):
    """One signed-in browser. Holds the hash of its current refresh token.

    Old refresh-token hashes are kept for a short history so that a stolen, already-rotated
    token can be recognised when it is replayed (refresh-token reuse detection).
    """

    user_id: PydanticObjectId
    refresh_token_hash: str
    previous_token_hashes: list[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=utcnow)
    rotated_at: datetime | None = None
    expires_at: datetime
    revoked_at: datetime | None = None
    revoke_reason: str | None = None
    user_agent: str | None = None
    ip: str | None = None

    class Settings:
        name = "sessions"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel("refresh_token_hash", unique=True, name="refresh_token_hash_unique"),
            IndexModel("previous_token_hashes", name="previous_token_hashes"),
            IndexModel("user_id", name="user_id"),
            # MongoDB deletes sessions automatically once they expire.
            IndexModel("expires_at", expireAfterSeconds=0, name="expires_at_ttl"),
        ]

    def is_active(self, now: datetime) -> bool:
        return self.revoked_at is None and self.expires_at > now


class EmailTokenPurpose(StrEnum):
    VERIFY_EMAIL = "verify_email"
    RESET_PASSWORD = "reset_password"  # noqa: S105 - a purpose label, not a secret


class EmailToken(Document):
    """A single-use secret sent by email (verification or password-reset link).

    Only the SHA-256 of the token is stored: a database leak does not reveal usable links.
    """

    user_id: PydanticObjectId
    purpose: EmailTokenPurpose
    token_hash: str
    email: str  # the address the link was sent to; it must still be the account's address
    created_at: datetime = Field(default_factory=utcnow)
    expires_at: datetime

    class Settings:
        name = "email_tokens"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel("token_hash", unique=True, name="token_hash_unique"),
            IndexModel([("user_id", 1), ("purpose", 1)], name="user_purpose"),
            IndexModel("expires_at", expireAfterSeconds=0, name="expires_at_ttl"),
        ]
