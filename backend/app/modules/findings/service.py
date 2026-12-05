"""Findings list, detail, status changes and scan history (FR-22, FR-23, UC-07)."""

from beanie import PydanticObjectId

from app.api.access import ProjectContext
from app.core.exceptions import NotFoundError
from app.modules.compliance.owasp import owasp_label
from app.modules.findings.models import Finding, ScanSubmission, StatusChange
from app.modules.findings.repository import FindingFilter, FindingRepository, ScanRepository
from app.modules.findings.schemas import (
    FindingDetailOut,
    FindingOut,
    FindingSort,
    LocationOut,
    ScanOut,
    StatusChangeOut,
)
from app.modules.reports.snapshots import record_snapshot
from app.modules.users.repository import UserRepository
from app.shared.enums import FindingStatus
from app.shared.schemas import Page


class FindingService:
    def __init__(
        self, findings: FindingRepository, scans: ScanRepository, users: UserRepository
    ) -> None:
        self.findings = findings
        self.scans = scans
        self.users = users

    async def list(
        self, ctx: ProjectContext, flt: FindingFilter, sort: FindingSort, page: int, page_size: int
    ) -> Page[FindingOut]:
        items, total = await self.findings.list(flt, sort, (page - 1) * page_size, page_size)
        return Page[FindingOut](
            items=[to_finding_out(f) for f in items], total=total, page=page, page_size=page_size
        )

    async def get(self, ctx: ProjectContext, finding_id: PydanticObjectId) -> FindingDetailOut:
        finding = await self._get(ctx, finding_id)
        return await self._detail(ctx, finding)

    async def change_status(
        self,
        ctx: ProjectContext,
        finding_id: PydanticObjectId,
        status: FindingStatus,
        note: str | None,
    ) -> FindingDetailOut:
        ctx.org.require_admin()  # Viewers cannot change finding status (UC-07 A1)
        finding = await self._get(ctx, finding_id)
        if finding.status != status:
            change = StatusChange(
                from_status=finding.status,
                to_status=status,
                changed_by=ctx.org.user_id,
                note=note or None,
            )
            previous = finding.status
            finding = await self.findings.change_status(finding, status, change)
            await record_snapshot(
                ctx.project_id,
                ctx.project.org_id,
                "status",
                fixed=int(status is FindingStatus.FIXED),
                reopened=int(previous is FindingStatus.FIXED and status is FindingStatus.OPEN),
            )
        return await self._detail(ctx, finding)

    async def list_scans(self, ctx: ProjectContext, page: int, page_size: int) -> Page[ScanOut]:
        items, total = await self.scans.list(ctx.project_id, (page - 1) * page_size, page_size)
        return Page[ScanOut](
            items=[to_scan_out(s) for s in items], total=total, page=page, page_size=page_size
        )

    async def _get(self, ctx: ProjectContext, finding_id: PydanticObjectId) -> Finding:
        finding = await self.findings.get_in_project(ctx.project_id, finding_id)
        if finding is None:
            raise NotFoundError("Finding not found.")
        return finding

    async def _detail(self, ctx: ProjectContext, finding: Finding) -> FindingDetailOut:
        user_ids = {c.changed_by for c in finding.status_history if c.changed_by is not None}
        users = await self.users.get_many(user_ids) if user_ids else {}
        history = [
            StatusChangeOut(
                from_status=c.from_status,
                to_status=c.to_status,
                changed_at=c.changed_at,
                changed_by_name=(
                    users[c.changed_by].name
                    if c.changed_by is not None and c.changed_by in users
                    else None
                ),
                note=c.note,
            )
            for c in reversed(finding.status_history)
        ]
        times_seen = await self.findings.count_scans_containing(ctx.project_id, finding.fingerprint)
        return FindingDetailOut(
            **to_finding_out(finding).model_dump(),
            status_history=history,
            times_seen=times_seen,
        )


def to_finding_out(finding: Finding) -> FindingOut:
    assert finding.id is not None  # noqa: S101
    return FindingOut(
        id=finding.id,
        fingerprint=finding.fingerprint,
        vulnerability_type=finding.vulnerability_type,
        severity=finding.severity,
        cwe=finding.cwe,
        owasp_category=finding.owasp_category,
        owasp_label=owasp_label(finding.owasp_category, "2021"),
        owasp_category_2025=finding.owasp_category_2025,
        owasp_label_2025=owasp_label(finding.owasp_category_2025, "2025"),
        location=(
            LocationOut.model_validate(finding.location.model_dump())
            if finding.location is not None
            else None
        ),
        rule_ids=finding.rule_ids,
        reporting_engines=finding.reporting_engines,
        confidence_score=finding.confidence_score,
        status=finding.status,
        first_seen_at=finding.first_seen_at,
        last_seen_at=finding.last_seen_at,
    )


def to_scan_out(scan: ScanSubmission) -> ScanOut:
    assert scan.id is not None  # noqa: S101
    return ScanOut(
        id=scan.id,
        received_at=scan.received_at,
        source=scan.source,
        scope=scan.scope,
        commit=scan.commit,
        durations_ms=scan.durations_ms,
        engines=scan.engines,
        incomplete_engines=scan.incomplete_engines,
        scanner_version=scan.scanner_version,
        scan_started_at=scan.scan_started_at,
        scan_finished_at=scan.scan_finished_at,
        total_findings=scan.total_findings,
        severity_counts=scan.severity_counts,
        new_findings=scan.new_findings,
        fixed_findings=scan.fixed_findings,
        reopened_findings=scan.reopened_findings,
    )
