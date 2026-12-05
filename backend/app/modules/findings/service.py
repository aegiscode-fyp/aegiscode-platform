"""Findings list, detail, status changes and scan history (FR-22, FR-23, UC-07)."""

from collections.abc import Sequence

from beanie import PydanticObjectId

from app.api.access import ProjectContext
from app.core.exceptions import NotFoundError, UnprocessableError
from app.modules.audit.models import AuditAction
from app.modules.audit.service import record as audit
from app.modules.compliance.owasp import owasp_label
from app.modules.findings.models import Finding, ScanSubmission, StatusChange
from app.modules.findings.repository import (
    FindingFilter,
    FindingRepository,
    Fingerprints,
    ScanRepository,
)
from app.modules.findings.schemas import (
    FacetValue,
    FindingBulkStatusOut,
    FindingDetailOut,
    FindingFacetsOut,
    FindingOut,
    FindingSort,
    LocationOut,
    ScanCompareOut,
    ScanOut,
    StatusChangeOut,
)
from app.modules.reports.snapshots import record_snapshot
from app.modules.users.repository import UserRepository
from app.shared.enums import FindingStatus, ScanScope
from app.shared.schemas import Page

COMPARE_LIST_LIMIT = 500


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

    async def scan_fingerprints(
        self, ctx: ProjectContext, scan_id: PydanticObjectId
    ) -> Fingerprints:
        """The findings one scan reported, to show only those (a link from the scan history)."""
        return (await self._scan(ctx, scan_id)).fingerprints

    async def facets(self, ctx: ProjectContext) -> FindingFacetsOut:
        rows = await self.findings.facets(ctx.project_id)
        return FindingFacetsOut(
            types=[FacetValue(value=v, count=n) for v, n in rows["types"] if v is not None],
            cwes=[FacetValue(value=v, count=n) for v, n in rows["cwes"]],
        )

    async def compare_scans(
        self, ctx: ProjectContext, first_id: PydanticObjectId, second_id: PydanticObjectId
    ) -> ScanCompareOut:
        if first_id == second_id:
            raise UnprocessableError("Pick two different scans.", code="same_scan")
        first, second = await self._scan(ctx, first_id), await self._scan(ctx, second_id)
        older, newer = sorted((first, second), key=lambda s: (s.received_at, str(s.id)))
        before, after = set(older.fingerprints), set(newer.fingerprints)
        new, fixed = sorted(after - before), sorted(before - after)
        engines_covered = set(older.engines) <= set(newer.engines) - set(newer.incomplete_engines)
        return ScanCompareOut(
            older=to_scan_out(older),
            newer=to_scan_out(newer),
            new=[
                to_finding_out(f)
                for f in await self.findings.by_fingerprints(
                    ctx.project_id, new, COMPARE_LIST_LIMIT
                )
            ],
            fixed=[
                to_finding_out(f)
                for f in await self.findings.by_fingerprints(
                    ctx.project_id, fixed, COMPARE_LIST_LIMIT
                )
            ],
            new_total=len(new),
            fixed_total=len(fixed),
            unchanged_total=len(before & after),
            fixed_is_certain=newer.scope is ScanScope.FULL and engines_covered,
            list_limit=COMPARE_LIST_LIMIT,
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
        previous = await self._apply_status(ctx, finding, status, note)
        if previous is not None:
            await self._snapshot(ctx, status, [previous])
        return await self._detail(ctx, finding)

    async def change_status_bulk(
        self,
        ctx: ProjectContext,
        finding_ids: Sequence[PydanticObjectId],
        status: FindingStatus,
        note: str | None,
    ) -> FindingBulkStatusOut:
        ctx.org.require_admin()
        wanted = list(dict.fromkeys(finding_ids))  # drop repeats, keep order
        findings = await self.findings.many_in_project(ctx.project_id, wanted)
        if len(findings) != len(wanted):
            # All or nothing, and the same answer as one unknown finding: nothing is revealed
            # about ids from other projects.
            raise NotFoundError("Finding not found.")
        previous = [
            old
            for finding in findings
            if (old := await self._apply_status(ctx, finding, status, note)) is not None
        ]
        if previous:
            await self._snapshot(ctx, status, previous)
        return FindingBulkStatusOut(updated=len(previous), unchanged=len(findings) - len(previous))

    async def _apply_status(
        self, ctx: ProjectContext, finding: Finding, status: FindingStatus, note: str | None
    ) -> FindingStatus | None:
        """Change one finding's status with history and audit; return the old status if changed."""
        if finding.status == status:
            return None
        previous = finding.status
        change = StatusChange(
            from_status=previous, to_status=status, changed_by=ctx.org.user_id, note=note or None
        )
        await self.findings.change_status(finding, status, change)
        await audit(
            AuditAction.FINDING_STATUS_CHANGED,
            org_id=ctx.project.org_id,
            actor_id=ctx.org.user_id,
            project_id=ctx.project_id,
            project=ctx.project.name,
            finding_id=str(finding.id),
            vulnerability_type=finding.vulnerability_type,
            severity=finding.severity.value,
            old_status=previous.value,
            new_status=status.value,
            note=note or None,
        )
        return previous

    async def _snapshot(
        self, ctx: ProjectContext, status: FindingStatus, previous: Sequence[FindingStatus]
    ) -> None:
        await record_snapshot(
            ctx.project_id,
            ctx.project.org_id,
            "status",
            fixed=len(previous) if status is FindingStatus.FIXED else 0,
            reopened=(
                sum(old is FindingStatus.FIXED for old in previous)
                if status is FindingStatus.OPEN
                else 0
            ),
        )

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

    async def _scan(self, ctx: ProjectContext, scan_id: PydanticObjectId) -> ScanSubmission:
        return await get_scan(self.scans, ctx, scan_id)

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


async def get_scan(
    scans: ScanRepository, ctx: ProjectContext, scan_id: PydanticObjectId
) -> ScanSubmission:
    """A completed scan of this project; any other id (other project, unknown) is not found."""
    scan = await scans.get_in_project(ctx.project_id, scan_id)
    if scan is None:
        raise NotFoundError("Scan not found.")
    return scan


async def scan_fingerprints(
    scans: ScanRepository, ctx: ProjectContext, scan_id: PydanticObjectId
) -> Fingerprints:
    return (await get_scan(scans, ctx, scan_id)).fingerprints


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
