from datetime import datetime

from app.modules.audit.models import AuditAction, DetailValue
from app.shared.schemas import ApiModel, ObjectIdStr


class AuditActorOut(ApiModel):
    id: ObjectIdStr
    name: str


class AuditEventOut(ApiModel):
    id: ObjectIdStr
    at: datetime
    action: AuditAction
    actor: AuditActorOut | None  # None = the system, or an account that no longer exists
    actor_removed: bool
    project_id: ObjectIdStr | None
    project_name: str | None  # None when the project was deleted (see details.project)
    details: dict[str, DetailValue]
