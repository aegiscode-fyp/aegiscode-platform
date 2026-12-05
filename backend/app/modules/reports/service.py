"""Report service (SRS class ReportService: getSeverityBreakdown, getTrends, mapToCompliance).

Everything is computed from stored counts and anonymized findings only (business rule 4).
"""

from datetime import UTC, datetime, timedelta
from typing import Any

from app.api.access import ProjectContext
from app.modules.compliance.cwe_names import cwe_name
from app.modules.compliance.owasp import OWASP_CATEGORIES, OwaspEdition
from app.modules.findings.repository import ScanRepository
from app.modules.findings.service import to_scan_out
from app.modules.reports.repository import ReportRepository
from app.modules.reports.schemas import (
    CategoryOut,
    ComplianceOut,
    ComplianceStandard,
    CweOut,
    SummaryOut,
    TrendBucket,
    TrendPoint,
    TrendRange,
    TrendsOut,
    TypeCount,
)
from app.modules.reports.snapshots import open_by_severity
from app.shared.enums import Engine, FindingStatus, Severity
from app.shared.time import utcnow

_RANGE_DAYS = {TrendRange.D30: 30, TrendRange.D90: 90}
MAX_DAYS = 730  # "all" shows at most two years of daily points
MAX_SUBMISSION_POINTS = 200
_BY_RANK = {s.rank: s for s in Severity}
_EDITION: dict[ComplianceStandard, OwaspEdition] = {
    ComplianceStandard.OWASP2021: "2021",
    ComplianceStandard.OWASP2025: "2025",
}


def _counts(rows: list[dict[str, Any]] | None, keys: list[str]) -> dict[str, int]:
    found = {str(r["_id"]): int(r["n"]) for r in rows or [] if r.get("_id") is not None}
    return {k: found.get(k, 0) for k in keys}


def _first_count(rows: list[dict[str, Any]] | None) -> int:
    return int(rows[0]["n"]) if rows else 0


def _day(moment: datetime) -> datetime:
    moment = moment.astimezone(UTC)
    return datetime(moment.year, moment.month, moment.day, tzinfo=UTC)


def _severity(rank: Any) -> Severity | None:
    return _BY_RANK.get(rank) if isinstance(rank, int) else None


class ReportService:
    def __init__(self, reports: ReportRepository, scans: ScanRepository) -> None:
        self.reports = reports
        self.scans = scans

    async def summary(self, ctx: ProjectContext) -> SummaryOut:
        now = utcnow()
        facets = await self.reports.summary_facets(ctx.project_id, now - timedelta(days=30))
        total_scans = await self.scans.count(ctx.project_id)
        latest = await self.scans.latest(ctx.project_id)
        return SummaryOut(
            has_data=total_scans > 0,
            total=_first_count(facets.get("total")),
            severity=_counts(facets.get("severity"), [s.value for s in Severity]),
            engines=_counts(facets.get("engines"), [e.value for e in Engine]),
            status=_counts(facets.get("status"), [s.value for s in FindingStatus]),
            top_types=[
                TypeCount(vulnerability_type=str(r["_id"]), count=int(r["n"]))
                for r in facets.get("top_types") or []
            ],
            fixed_last_30_days=_first_count(facets.get("fixed_recent")),
            total_scans=total_scans,
            last_scan=to_scan_out(latest) if latest else None,
        )

    async def trends(
        self, ctx: ProjectContext, range_: TrendRange, bucket: TrendBucket
    ) -> TrendsOut:
        now = utcnow()
        today = _day(now)
        if range_ in _RANGE_DAYS:
            start = today - timedelta(days=_RANGE_DAYS[range_] - 1)
        else:
            first = await self.reports.first_snapshot_at(ctx.project_id)
            start = max(_day(first) if first else today, today - timedelta(days=MAX_DAYS - 1))

        if bucket is TrendBucket.SUBMISSION:
            since = None if range_ is TrendRange.ALL else start
            snapshots = await self.reports.scan_snapshots(
                ctx.project_id, since, MAX_SUBMISSION_POINTS
            )
            scan_points = [
                TrendPoint(
                    date=s.at,
                    open=s.open_by_severity,
                    new=s.new,
                    fixed=s.fixed,
                    reopened=s.reopened,
                )
                for s in snapshots
            ]
            return TrendsOut(range=range_, bucket=bucket, points=scan_points)

        before = await self.reports.last_snapshot_before(ctx.project_id, start)
        zero = {s.value: 0 for s in Severity}
        current = dict(before.open_by_severity) if before else zero
        by_day = {
            _day(row["_id"].replace(tzinfo=UTC)): row
            for row in await self.reports.daily_buckets(ctx.project_id, start)
        }
        points: list[TrendPoint] = []
        day = start
        while day <= today:
            row = by_day.get(day)
            if row is not None:
                current = {**zero, **row["open"]}
            points.append(
                TrendPoint(
                    date=day,
                    open=dict(current),
                    new=int(row["new"]) if row else 0,
                    fixed=int(row["fixed"]) if row else 0,
                    reopened=int(row["reopened"]) if row else 0,
                )
            )
            day += timedelta(days=1)
        # Today ends at the live state (also covers data from before snapshots existed).
        points[-1].open = await open_by_severity(ctx.project_id)
        return TrendsOut(range=range_, bucket=bucket, points=points)

    async def compliance(self, ctx: ProjectContext, standard: ComplianceStandard) -> ComplianceOut:
        edition = _EDITION[standard]
        field = "owasp_category" if edition == "2021" else "owasp_category_2025"
        facets = await self.reports.compliance_facets(ctx.project_id, field)
        by_category = {row["_id"]: row for row in facets.get("categories") or []}
        categories = [
            CategoryOut(
                id=f"{code}:{edition}",
                code=code,
                name=name,
                count=int(by_category[code]["n"]) if code in by_category else 0,
                highest_severity=_severity(by_category.get(code, {}).get("rank")),
            )
            for code, name in OWASP_CATEGORIES[edition].items()
        ]
        cwes = [
            CweOut(
                id=row["_id"]["cwe"],
                name=cwe_name(row["_id"]["cwe"]),
                category=row["_id"].get("category"),
                count=int(row["n"]),
                highest_severity=_severity(row["rank"]) or Severity.INFO,
            )
            for row in facets.get("cwes") or []
        ]
        unmapped = by_category.get(None, {}).get("n", 0)
        return ComplianceOut(
            standard=standard,
            edition=edition,
            total=_first_count(facets.get("total")),
            categories=categories,
            cwes=cwes,
            unmapped=int(unmapped),
            without_cwe=_first_count(facets.get("without_cwe")),
        )
