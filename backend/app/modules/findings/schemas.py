from datetime import datetime
from enum import StrEnum
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import Query
from pydantic import Field, StringConstraints

from app.shared.enums import Engine, FindingStatus, ScanScope, ScanSource, Severity
from app.shared.schemas import ApiModel, InputModel, ObjectIdStr

# Query parameters of the findings filters, shared by the findings list and the export.
OwaspCategoryParam = Annotated[str, Query(pattern=r"^(A(0[1-9]|10)|unmapped)$")]
VulnTypeParam = Annotated[str, Query(pattern=r"^[a-z0-9][a-z0-9-]{0,127}$")]
CweParam = Annotated[str, Query(pattern=r"^(CWE-[1-9][0-9]{0,4}|none)$")]  # none = without a CWE
SEARCH_MAX_LENGTH = 200


def clean_search(q: str | None) -> str | None:
    return q.strip() or None if q else None


Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=280)]


class FindingSort(StrEnum):
    """Allow-listed sort orders (user input never becomes a raw sort field)."""

    SEVERITY = "severity"
    LAST_SEEN = "lastSeen"
    FIRST_SEEN = "firstSeen"


class StatusChangeOut(ApiModel):
    from_status: FindingStatus | None
    to_status: FindingStatus
    changed_at: datetime
    changed_by_name: str | None  # None = changed automatically by a scan
    note: str | None


class LocationOut(ApiModel):
    file: str | None  # project-relative path, or "sha256:<hex>" when the scanner hid it
    line: int | None
    endpoint: str | None
    param: str | None


class FindingOut(ApiModel):
    id: ObjectIdStr
    fingerprint: str
    vulnerability_type: str
    severity: Severity
    cwe: str | None
    owasp_category: str | None  # Top 10:2021
    owasp_label: str | None
    owasp_category_2025: str | None
    owasp_label_2025: str | None
    location: LocationOut | None
    rule_ids: list[str]
    reporting_engines: list[Engine]
    confidence_score: float | None
    status: FindingStatus
    first_seen_at: datetime
    last_seen_at: datetime


class FindingDetailOut(FindingOut):
    status_history: list[StatusChangeOut]
    times_seen: int


class FindingStatusIn(InputModel):
    status: FindingStatus
    note: Note | None = None


BULK_STATUS_MAX = 100


class FindingBulkStatusIn(FindingStatusIn):
    """The same status for up to 100 findings of one project, e.g. "dismiss these 12"."""

    ids: Annotated[list[PydanticObjectId], Field(min_length=1, max_length=BULK_STATUS_MAX)]


class FindingBulkStatusOut(ApiModel):
    updated: int  # findings whose status changed
    unchanged: int  # already had that status


class ScanOut(ApiModel):
    id: ObjectIdStr
    received_at: datetime
    source: ScanSource
    scope: ScanScope
    commit: str | None
    durations_ms: dict[str, int]  # per engine, milliseconds
    engines: list[Engine]
    incomplete_engines: list[Engine]
    scanner_version: str
    scan_started_at: datetime
    scan_finished_at: datetime
    total_findings: int
    severity_counts: dict[str, int]
    new_findings: int
    fixed_findings: int
    reopened_findings: int


class FacetValue(ApiModel):
    value: str | None  # None = findings without a CWE
    count: int


class FindingFacetsOut(ApiModel):
    """Values present in the project, so the filters only offer options that match something."""

    types: list[FacetValue]
    cwes: list[FacetValue]


class ScanCompareOut(ApiModel):
    """What changed between two scans (FR-22, UC-07 step 6). ``older`` is always the earlier one.

    ``fixed`` lists findings the earlier scan reported and the later one did not. They count as
    fixed only when ``fixed_is_certain``: the later scan was a full scan that ran, without
    warnings, every engine the earlier one ran. Otherwise they may simply not have been scanned.
    """

    older: ScanOut
    newer: ScanOut
    new: list[FindingOut]
    fixed: list[FindingOut]
    new_total: int
    fixed_total: int
    unchanged_total: int
    fixed_is_certain: bool
    list_limit: int  # the lists hold at most this many findings each (most severe first)
