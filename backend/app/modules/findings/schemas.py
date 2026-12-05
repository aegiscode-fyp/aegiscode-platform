from datetime import datetime
from enum import StrEnum
from typing import Annotated

from pydantic import StringConstraints

from app.shared.enums import Engine, FindingStatus, ScanScope, ScanSource, Severity
from app.shared.schemas import ApiModel, InputModel, ObjectIdStr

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
