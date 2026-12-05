from datetime import datetime

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel

from app.shared.enums import ApiKeyStatus
from app.shared.time import utcnow


class ApiKey(Document):
    """A project's ingest key. Only its SHA-256 hash is stored; the key itself is shown once."""

    project_id: PydanticObjectId
    org_id: PydanticObjectId
    prefix: str
    key_hash: str
    status: ApiKeyStatus = ApiKeyStatus.ACTIVE
    created_by: PydanticObjectId
    created_at: datetime = Field(default_factory=utcnow)
    revoked_at: datetime | None = None
    revoked_by: PydanticObjectId | None = None
    last_used_at: datetime | None = None

    class Settings:
        name = "api_keys"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel("key_hash", unique=True, name="key_hash_unique"),
            # The database itself guarantees at most one active key per project.
            IndexModel(
                "project_id",
                unique=True,
                name="one_active_key_per_project",
                partialFilterExpression={"status": ApiKeyStatus.ACTIVE.value},
            ),
        ]
