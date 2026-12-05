from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.api.access import ProjectMember
from app.core import rate_limit as limits
from app.core.middleware import require_csrf_header
from app.core.rate_limit import RateLimiter, get_rate_limiter
from app.modules.compliance.owasp import DEFAULT_EDITION, OwaspEdition
from app.modules.findings.repository import ACTIVE_STATUSES, FindingFilter, ScanRepository
from app.modules.findings.schemas import (
    SEARCH_MAX_LENGTH,
    CweParam,
    OwaspCategoryParam,
    VulnTypeParam,
    clean_search,
)
from app.modules.findings.service import scan_fingerprints
from app.modules.reports.export import ExportService, recent_exports
from app.modules.reports.renderer import PdfRenderer, get_pdf_renderer
from app.modules.reports.repository import ReportRepository
from app.modules.reports.schemas import (
    ComplianceOut,
    ComplianceStandard,
    ExportFilters,
    ExportFormat,
    ExportRecordOut,
    SummaryOut,
    TrendBucket,
    TrendRange,
    TrendsOut,
)
from app.modules.reports.service import ReportService
from app.shared.enums import Engine, FindingStatus, Severity

router = APIRouter(prefix="/projects/{project_id}/reports", tags=["reports"])


def get_report_service() -> ReportService:
    return ReportService(ReportRepository(), ScanRepository())


Service = Annotated[ReportService, Depends(get_report_service)]


def get_export_service(
    reports: Service, renderer: Annotated[PdfRenderer, Depends(get_pdf_renderer)]
) -> ExportService:
    return ExportService(reports, renderer)


Exports = Annotated[ExportService, Depends(get_export_service)]


@router.get("/summary", response_model=SummaryOut)
async def report_summary(ctx: ProjectMember, service: Service) -> SummaryOut:
    """KPI tiles, severity and engine breakdown, top types (FR-24). Any member (UC-07 A1)."""
    return await service.summary(ctx)


@router.get("/trends", response_model=TrendsOut)
async def report_trends(
    ctx: ProjectMember,
    service: Service,
    range_: Annotated[TrendRange, Query(alias="range")] = TrendRange.D30,
    bucket: TrendBucket = TrendBucket.DAY,
) -> TrendsOut:
    """Open findings per severity over time, with new and fixed counts (FR-25)."""
    return await service.trends(ctx, range_, bucket)


@router.get("/compliance", response_model=ComplianceOut)
async def report_compliance(
    ctx: ProjectMember,
    service: Service,
    standard: ComplianceStandard = ComplianceStandard.OWASP2025,
) -> ComplianceOut:
    """OWASP Top 10 categories (all ten, zero rows included), CWE table, unmapped (FR-26, A3)."""
    return await service.compliance(ctx, standard)


@router.get(
    "/export",
    response_class=Response,
    dependencies=[Depends(require_csrf_header)],
    responses={
        200: {
            "content": {"application/pdf": {}, "application/json": {}},
            "description": "The complete report file, sent as an attachment.",
        },
        500: {"description": "export_failed: nothing was generated (UC-07 E5)."},
    },
)
async def export_report(
    ctx: ProjectMember,
    exports: Exports,
    limiter: Annotated[RateLimiter, Depends(get_rate_limiter)],
    format_: Annotated[ExportFormat, Query(alias="format")],
    standard: ComplianceStandard = ComplianceStandard.OWASP2025,
    severity: Annotated[list[Severity] | None, Query(max_length=5)] = None,
    status: Annotated[list[FindingStatus] | None, Query(max_length=4)] = None,
    engine: Annotated[list[Engine] | None, Query(max_length=3)] = None,
    owasp: Annotated[list[OwaspCategoryParam] | None, Query(max_length=11)] = None,
    owasp_edition: Annotated[OwaspEdition, Query(alias="owaspEdition")] = DEFAULT_EDITION,
    type: Annotated[list[VulnTypeParam] | None, Query(max_length=20)] = None,
    cwe: Annotated[list[CweParam] | None, Query(max_length=20)] = None,
    q: Annotated[str | None, Query(max_length=SEARCH_MAX_LENGTH)] = None,
    scan: PydanticObjectId | None = None,
) -> Response:
    """Download the project's report as PDF or JSON (FR-27). Any member may export (UC-07 A1).

    Needs the X-CSRF-Token header like a write, so a plain link from another site cannot
    trigger it. The findings filters are the same as on the findings list; without `status`,
    open and confirmed findings are listed. The file is built completely before anything is
    sent: on failure the answer is a JSON error and no file (UC-07 E5). Only a record of the
    export is stored, never the file.
    """
    await limiter.hit(limits.EXPORT_PER_USER, str(ctx.org.user_id))
    statuses = status or [FindingStatus(s) for s in ACTIVE_STATUSES]
    search = clean_search(q)
    filters = ExportFilters(
        status=statuses,
        severity=severity or [],
        engine=engine or [],
        owasp=owasp or [],
        owasp_edition=owasp_edition,
        type=type or [],
        cwe=cwe or [],
        q=search,
        scan=str(scan) if scan is not None else None,
    )
    flt = FindingFilter(
        ctx.project_id,
        severities=severity,
        statuses=statuses,
        engines=engine,
        owasp_categories=owasp,
        owasp_edition=owasp_edition,
        types=type,
        cwes=cwe,
        search=search,
        fingerprints=(
            await scan_fingerprints(ScanRepository(), ctx, scan) if scan is not None else None
        ),
    )
    file = await exports.build(ctx, format_, standard, flt, filters)
    await exports.record(ctx, format_, file.finding_count, file.truncated, filters)
    return Response(
        content=file.body,
        media_type=file.media_type,
        headers={
            # The slug is ASCII letters, digits and dashes only: safe in this header.
            "Content-Disposition": f'attachment; filename="{file.filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/exports", response_model=list[ExportRecordOut])
async def list_exports(ctx: ProjectMember) -> list[ExportRecordOut]:
    """The 20 most recent exports of this project: who, when, which format (SRS class Report)."""
    return await recent_exports(ctx)
