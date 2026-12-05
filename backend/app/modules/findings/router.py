from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Query

from app.api.access import ProjectAdmin, ProjectMember
from app.modules.compliance.owasp import DEFAULT_EDITION, OwaspEdition
from app.modules.findings.repository import FindingFilter, FindingRepository, ScanRepository
from app.modules.findings.schemas import (
    FindingDetailOut,
    FindingOut,
    FindingSort,
    FindingStatusIn,
    ScanOut,
)
from app.modules.findings.service import FindingService
from app.modules.users.repository import UserRepository
from app.shared.enums import Engine, FindingStatus, Severity
from app.shared.schemas import Page

router = APIRouter(prefix="/projects/{project_id}", tags=["findings"])

OwaspCategory = Annotated[str, Query(pattern=r"^(A(0[1-9]|10)|unmapped)$")]
PageNumber = Annotated[int, Query(ge=1, le=10_000)]
PageSize = Annotated[int, Query(ge=1, le=100)]


def get_finding_service() -> FindingService:
    return FindingService(FindingRepository(), ScanRepository(), UserRepository())


Service = Annotated[FindingService, Depends(get_finding_service)]


@router.get("/findings", response_model=Page[FindingOut])
async def list_findings(
    ctx: ProjectMember,
    service: Service,
    severity: Annotated[list[Severity] | None, Query(max_length=5)] = None,
    status: Annotated[list[FindingStatus] | None, Query(max_length=4)] = None,
    engine: Annotated[list[Engine] | None, Query(max_length=3)] = None,
    owasp: Annotated[list[OwaspCategory] | None, Query(max_length=11)] = None,
    owasp_edition: Annotated[OwaspEdition, Query(alias="owaspEdition")] = DEFAULT_EDITION,
    sort: FindingSort = FindingSort.SEVERITY,
    page: PageNumber = 1,
    page_size: Annotated[int, Query(alias="pageSize", ge=1, le=100)] = 25,
) -> Page[FindingOut]:
    flt = FindingFilter(
        ctx.project_id,
        severities=severity,
        statuses=status,
        engines=engine,
        owasp_categories=owasp,
        owasp_edition=owasp_edition,
    )
    return await service.list(ctx, flt, sort, page, page_size)


@router.get("/findings/{finding_id}", response_model=FindingDetailOut)
async def get_finding(
    finding_id: PydanticObjectId, ctx: ProjectMember, service: Service
) -> FindingDetailOut:
    return await service.get(ctx, finding_id)


@router.patch("/findings/{finding_id}/status", response_model=FindingDetailOut)
async def change_finding_status(
    finding_id: PydanticObjectId, body: FindingStatusIn, ctx: ProjectAdmin, service: Service
) -> FindingDetailOut:
    return await service.change_status(ctx, finding_id, body.status, body.note)


@router.get("/scans", response_model=Page[ScanOut])
async def list_scans(
    ctx: ProjectMember,
    service: Service,
    page: PageNumber = 1,
    page_size: Annotated[int, Query(alias="pageSize", ge=1, le=100)] = 20,
) -> Page[ScanOut]:
    return await service.list_scans(ctx, page, page_size)
