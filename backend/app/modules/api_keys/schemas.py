from datetime import datetime

from app.shared.schemas import ApiModel


class ApiKeyStatusOut(ApiModel):
    active: bool
    prefix: str | None = None  # e.g. "aegis_k3j9x2ab_…", enough to recognise the key
    created_at: datetime | None = None
    last_used_at: datetime | None = None


class ApiKeyCreatedOut(ApiModel):
    """Returned once, when the key is generated. The full key is never retrievable again."""

    key: str
    prefix: str
    created_at: datetime
