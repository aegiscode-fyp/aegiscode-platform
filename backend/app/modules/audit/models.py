from datetime import datetime
from enum import StrEnum

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel

from app.shared.time import utcnow

RETENTION_DAYS = 365


class AuditAction(StrEnum):
    ORG_RENAMED = "org.renamed"
    MEMBER_ADDED = "member.added"
    MEMBER_ROLE_CHANGED = "member.role_changed"
    MEMBER_REMOVED = "member.removed"
    MEMBER_LEFT = "member.left"
    INVITATION_CREATED = "invitation.created"
    INVITATION_REVOKED = "invitation.revoked"
    INVITATION_ACCEPTED = "invitation.accepted"
    INVITATION_DECLINED = "invitation.declined"
    PROJECT_CREATED = "project.created"
    PROJECT_UPDATED = "project.updated"
    PROJECT_DELETED = "project.deleted"
    API_KEY_CREATED = "api_key.created"
    API_KEY_REVOKED = "api_key.revoked"
    FINDING_STATUS_CHANGED = "finding.status_changed"


type DetailValue = str | int | bool | None


class AuditEvent(Document):
    """Who changed what in an organization (plan B6: audit_log). Append-only.

    ``details`` holds short labels (names, roles, statuses, a key's public prefix) captured at
    the time, so the entry still reads correctly after a project or member is gone. Never a
    secret: no API key, token or password ever goes in here.
    """

    org_id: PydanticObjectId
    project_id: PydanticObjectId | None = None
    actor_id: PydanticObjectId | None = None  # None = the system (e.g. a scan)
    action: AuditAction
    details: dict[str, DetailValue] = Field(default_factory=dict)
    at: datetime = Field(default_factory=utcnow)

    class Settings:
        name = "audit_log"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel([("org_id", 1), ("at", -1)], name="org_at"),
            IndexModel([("org_id", 1), ("project_id", 1), ("at", -1)], name="org_project_at"),
            # Old entries are removed by MongoDB after a year.
            IndexModel("at", expireAfterSeconds=RETENTION_DAYS * 86400, name="retention"),
        ]
