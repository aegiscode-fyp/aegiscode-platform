from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Query

from app.api.access import OrgAdmin
from app.modules.audit.models import AuditAction
from app.modules.audit.schemas import AuditEventOut
from app.modules.audit.service import AuditService
from app.modules.users.repository import UserRepository
from app.shared.schemas import Page

router = APIRouter(prefix="/orgs/{org_id}", tags=["audit"])


def get_audit_service() -> AuditService:
    return AuditService(UserRepository())


@router.get("/audit-log", response_model=Page[AuditEventOut])
async def list_audit_log(
    ctx: OrgAdmin,
    service: Annotated[AuditService, Depends(get_audit_service)],
    project: PydanticObjectId | None = None,
    action: Annotated[list[AuditAction] | None, Query(max_length=20)] = None,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(alias="pageSize", ge=1, le=100)] = 50,
) -> Page[AuditEventOut]:
    """Organization admins only: who changed what, newest first (kept for one year)."""
    return await service.list(
        ctx, project_id=project, actions=action, page=page, page_size=page_size
    )
