"""MongoDB connection lifecycle and Beanie initialisation."""

from typing import Any

from beanie import init_beanie
from pymongo import AsyncMongoClient, IndexModel
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import Settings

RATE_LIMIT_COLLECTION = "rate_limits"


class MongoState:
    client: AsyncMongoClient[dict[str, Any]] | None = None
    database: AsyncDatabase[dict[str, Any]] | None = None


_state = MongoState()


def document_models() -> list[type[Any]]:
    # Imported here so that modules can import the DB helpers without circular imports.
    from app.modules.api_keys.models import ApiKey
    from app.modules.audit.models import AuditEvent
    from app.modules.auth.models import EmailToken, Session
    from app.modules.findings.models import Finding, ScanSubmission
    from app.modules.invitations.models import Invitation
    from app.modules.organizations.models import Membership, Organization
    from app.modules.projects.models import Project
    from app.modules.reports.models import PostureSnapshot, Report
    from app.modules.users.models import User

    return [
        User,
        Session,
        EmailToken,
        Invitation,
        Organization,
        Membership,
        Project,
        ApiKey,
        Finding,
        ScanSubmission,
        PostureSnapshot,
        Report,
        AuditEvent,
    ]


async def connect(settings: Settings, database_name: str | None = None) -> AsyncDatabase[Any]:
    client: AsyncMongoClient[dict[str, Any]] = AsyncMongoClient(
        settings.mongo_uri.get_secret_value(),
        tz_aware=True,  # all datetimes come back as timezone-aware UTC
        appname="aegiscode-platform",
        serverSelectionTimeoutMS=5000,
    )
    database = client[database_name or settings.mongo_db]
    await init_beanie(database=database, document_models=document_models())
    await database[RATE_LIMIT_COLLECTION].create_indexes(
        [IndexModel("expires_at", expireAfterSeconds=0, name="rate_limit_ttl")]
    )
    _state.client, _state.database = client, database
    return database


async def disconnect() -> None:
    if _state.client is not None:
        await _state.client.close()
    _state.client = _state.database = None


def get_database() -> AsyncDatabase[Any]:
    if _state.database is None:
        raise RuntimeError("Database is not connected")
    return _state.database
