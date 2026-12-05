"""Audit log: record admin actions and list them for organization admins."""

import logging
from typing import Any

from beanie import PydanticObjectId

from app.api.access import OrgContext
from app.modules.audit.models import AuditAction, AuditEvent, DetailValue
from app.modules.audit.schemas import AuditActorOut, AuditEventOut
from app.modules.findings.repository import DESC
from app.modules.projects.models import Project
from app.modules.users.repository import UserRepository
from app.shared.schemas import Page

logger = logging.getLogger("aegiscode.audit")


async def record(
    action: AuditAction,
    *,
    org_id: PydanticObjectId,
    actor_id: PydanticObjectId | None,
    project_id: PydanticObjectId | None = None,
    **details: DetailValue,
) -> None:
    """Append an entry. Called after the change succeeded; a failure here is logged loudly but
    does not undo the change the user already made."""
    try:
        await AuditEvent(
            org_id=org_id, project_id=project_id, actor_id=actor_id, action=action, details=details
        ).insert()
    except Exception:
        logger.exception("could not write audit entry %s for org %s", action, org_id)


class AuditService:
    def __init__(self, users: UserRepository) -> None:
        self.users = users

    async def list(
        self,
        ctx: OrgContext,
        *,
        project_id: PydanticObjectId | None,
        actions: list[AuditAction] | None,
        page: int,
        page_size: int,
    ) -> Page[AuditEventOut]:
        ctx.require_admin()
        query: dict[str, Any] = {"org_id": ctx.org_id}
        if project_id is not None:
            query["project_id"] = project_id
        if actions:
            query["action"] = {"$in": [a.value for a in actions]}
        cursor = AuditEvent.find(query)
        total = await cursor.count()
        events = (
            await cursor.sort([("at", DESC), ("_id", DESC)])
            .skip((page - 1) * page_size)
            .limit(page_size)
            .to_list()
        )
        actor_ids = {e.actor_id for e in events if e.actor_id is not None}
        users = await self.users.get_many(actor_ids) if actor_ids else {}
        project_ids = {e.project_id for e in events if e.project_id is not None}
        projects = (
            {
                p.id: p.name
                for p in await Project.find({"_id": {"$in": list(project_ids)}}).to_list()
            }
            if project_ids
            else {}
        )
        items = [
            AuditEventOut(
                id=e.id,
                at=e.at,
                action=e.action,
                actor=(
                    AuditActorOut(id=e.actor_id, name=users[e.actor_id].name)
                    if e.actor_id is not None and e.actor_id in users
                    else None
                ),
                actor_removed=e.actor_id is not None and e.actor_id not in users,
                project_id=e.project_id,
                # The live name, or the name saved in the entry once the project is deleted.
                project_name=projects.get(e.project_id) if e.project_id else None,
                details=e.details,
            )
            for e in events
            if e.id is not None
        ]
        return Page[AuditEventOut](items=items, total=total, page=page, page_size=page_size)
