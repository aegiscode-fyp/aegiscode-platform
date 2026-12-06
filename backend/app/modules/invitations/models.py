from datetime import datetime

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel

from app.shared.enums import Role
from app.shared.time import utcnow


class Invitation(Document):
    """An emailed invitation to join an organization (for people who may not have an account).

    Only the SHA-256 of the link token is stored. Accepting requires signing in with the
    invited address, so a forwarded or leaked link is useless to anyone else.
    """

    org_id: PydanticObjectId
    email: str  # lower-cased
    role: Role
    token_hash: str
    invited_by: PydanticObjectId
    # Set when the admin picked the person from the member search, where the address was shown
    # partly hidden: it then stays hidden from admins (list, activity log) until they accept.
    invitee_id: PydanticObjectId | None = None
    created_at: datetime = Field(default_factory=utcnow)
    expires_at: datetime

    class Settings:
        name = "invitations"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel("token_hash", unique=True, name="token_hash_unique"),
            # One open invitation per address and organization; inviting again replaces it.
            IndexModel([("org_id", 1), ("email", 1)], unique=True, name="org_email_unique"),
            IndexModel("expires_at", expireAfterSeconds=0, name="expires_at_ttl"),
        ]
