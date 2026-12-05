from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Query

from app.api.access import ProjectAdmin, ProjectMember
from app.modules.compliance.owasp import DEFAULT_EDITION, OwaspEdition
from app.modules.findings.repository import FindingFilter, FindingRepository, ScanRepository
from app.modules.findings.schemas import (
    SEARCH_MAX_LENGTH,
    CweParam,
    FindingBulkStatusIn,
    FindingBulkStatusOut,
    FindingDetailOut,
    FindingFacetsOut,
    FindingOut,
    FindingSort,
    FindingStatusIn,
    OwaspCategoryParam,
    ScanCompareOut,
    ScanOut,
    VulnTypeParam,
    clean_search,
)
from app.modules.findings.service import FindingService
from app.modules.users.repository import UserRepository
from app.shared.enums import Engine, FindingStatus, Severity
from app.shared.schemas import Page

router = APIRouter(prefix="/projects/{project_id}", tags=["findings"])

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
    owasp: Annotated[list[OwaspCategoryParam] | None, Query(max_length=11)] = None,
    owasp_edition: Annotated[OwaspEdition, Query(alias="owaspEdition")] = DEFAULT_EDITION,
    type: Annotated[list[VulnTypeParam] | None, Query(max_length=20)] = None,
    cwe: Annotated[list[CweParam] | None, Query(max_length=20)] = None,
    q: Annotated[str | None, Query(max_length=SEARCH_MAX_LENGTH)] = None,
    scan: PydanticObjectId | None = None,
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
        types=type,
        cwes=cwe,
        search=clean_search(q),
        fingerprints=await service.scan_fingerprints(ctx, scan) if scan is not None else None,
    )
    return await service.list(ctx, flt, sort, page, page_size)


@router.get("/findings/facets", response_model=FindingFacetsOut)
async def finding_facets(ctx: ProjectMember, service: Service) -> FindingFacetsOut:
    return await service.facets(ctx)


@router.get("/findings/{finding_id}", response_model=FindingDetailOut)
async def get_finding(
    finding_id: PydanticObjectId, ctx: ProjectMember, service: Service
) -> FindingDetailOut:
    return await service.get(ctx, finding_id)


@router.patch("/findings/status", response_model=FindingBulkStatusOut)
async def change_findings_status(
    body: FindingBulkStatusIn, ctx: ProjectAdmin, service: Service
) -> FindingBulkStatusOut:
    """Give up to 100 findings of this project the same status (admins only)."""
    return await service.change_status_bulk(ctx, body.ids, body.status, body.note)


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


@router.get("/scans/compare", response_model=ScanCompareOut)
async def compare_scans(
    ctx: ProjectMember,
    service: Service,
    first: Annotated[PydanticObjectId, Query(alias="from")],
    second: Annotated[PydanticObjectId, Query(alias="to")],
) -> ScanCompareOut:
    return await service.compare_scans(ctx, first, second)
