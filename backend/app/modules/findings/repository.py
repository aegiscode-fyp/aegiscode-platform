from typing import Any

from beanie import PydanticObjectId
from beanie.odm.enums import SortDirection

from app.modules.compliance.owasp import DEFAULT_EDITION, OwaspEdition
from app.modules.findings.models import Finding, ScanSubmission, StatusChange
from app.modules.findings.schemas import FindingSort
from app.shared.enums import Engine, FindingStatus, Severity

ACTIVE_STATUSES = [FindingStatus.OPEN.value, FindingStatus.CONFIRMED.value]

ASC, DESC = SortDirection.ASCENDING, SortDirection.DESCENDING

_SORTS: dict[FindingSort, list[tuple[str, SortDirection]]] = {
    FindingSort.SEVERITY: [("severity_rank", DESC), ("last_seen_at", DESC), ("_id", ASC)],
    FindingSort.LAST_SEEN: [("last_seen_at", DESC), ("_id", ASC)],
    FindingSort.FIRST_SEEN: [("first_seen_at", DESC), ("_id", ASC)],
}


class FindingFilter:
    """Builds a MongoDB filter only from typed, validated values (enums and ObjectIds)."""

    def __init__(
        self,
        project_id: PydanticObjectId,
        *,
        severities: list[Severity] | None = None,
        statuses: list[FindingStatus] | None = None,
        engines: list[Engine] | None = None,
        owasp_categories: list[str] | None = None,
        owasp_edition: OwaspEdition = DEFAULT_EDITION,
    ) -> None:
        self.query: dict[str, Any] = {"project_id": project_id}
        if severities:
            self.query["severity"] = {"$in": [s.value for s in severities]}
        if statuses:
            self.query["status"] = {"$in": [s.value for s in statuses]}
        if engines:
            self.query["reporting_engines"] = {"$in": [e.value for e in engines]}
        if owasp_categories:
            # "unmapped" is a pseudo category for findings without an OWASP mapping.
            values: list[str | None] = [c for c in owasp_categories if c != "unmapped"]
            if "unmapped" in owasp_categories:
                values.append(None)
            field = "owasp_category" if owasp_edition == "2021" else "owasp_category_2025"
            self.query[field] = {"$in": values}


class FindingRepository:
    async def list(
        self, flt: FindingFilter, sort: FindingSort, skip: int, limit: int
    ) -> tuple[list[Finding], int]:
        query = Finding.find(flt.query)
        total = await query.count()
        items = await query.sort(_SORTS[sort]).skip(skip).limit(limit).to_list()
        return items, total

    async def get_in_project(
        self, project_id: PydanticObjectId, finding_id: PydanticObjectId
    ) -> Finding | None:
        # Always scoped by project: a finding id from another project is simply "not found".
        return await Finding.find_one(Finding.id == finding_id, Finding.project_id == project_id)

    async def change_status(
        self, finding: Finding, status: FindingStatus, change: StatusChange
    ) -> Finding:
        finding.status = status
        finding.status_history.append(change)
        await finding.save()
        return finding

    async def count_scans_containing(self, project_id: PydanticObjectId, fingerprint: str) -> int:
        return await ScanSubmission.find(
            {"project_id": project_id, "fingerprints": fingerprint}
        ).count()


def _completed_scans(project_id: PydanticObjectId) -> dict[str, Any]:
    # A submission still being processed (or abandoned mid-way) is not a scan yet.
    return {"project_id": project_id, "completed": {"$ne": False}}


class ScanRepository:
    async def list(
        self, project_id: PydanticObjectId, skip: int, limit: int
    ) -> tuple[list[ScanSubmission], int]:
        query = ScanSubmission.find(_completed_scans(project_id))
        total = await query.count()
        items = await query.sort([("received_at", DESC)]).skip(skip).limit(limit).to_list()
        return items, total

    async def latest(self, project_id: PydanticObjectId) -> ScanSubmission | None:
        return (
            await ScanSubmission.find(_completed_scans(project_id))
            .sort([("received_at", DESC)])
            .first_or_none()
        )

    async def count(self, project_id: PydanticObjectId) -> int:
        return await ScanSubmission.find(_completed_scans(project_id)).count()
