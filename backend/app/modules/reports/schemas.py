from datetime import datetime
from enum import StrEnum
from typing import Literal

from pydantic import Field

from app.modules.findings.schemas import FindingOut, ScanOut
from app.shared.enums import Engine, FindingStatus, Severity
from app.shared.schemas import ApiModel, ObjectIdStr


class TrendRange(StrEnum):
    D30 = "30d"
    D90 = "90d"
    ALL = "all"


class TrendBucket(StrEnum):
    DAY = "day"
    SUBMISSION = "submission"


class ComplianceStandard(StrEnum):
    OWASP2021 = "owasp2021"
    OWASP2025 = "owasp2025"


class TypeCount(ApiModel):
    vulnerability_type: str
    count: int


class SummaryOut(ApiModel):
    has_data: bool  # False until the first completed scan (UC-07 A2)
    total: int  # every finding, any status
    severity: dict[str, int]  # active (open + confirmed) per severity
    engines: dict[str, int]  # active findings each engine reported
    status: dict[str, int]
    top_types: list[TypeCount]  # the five most frequent active vulnerability types
    fixed_last_30_days: int
    total_scans: int
    last_scan: ScanOut | None


class TrendPoint(ApiModel):
    date: datetime  # day start (UTC) for bucket=day, the scan time for bucket=submission
    open: dict[str, int]  # active findings per severity at the end of the bucket
    new: int
    fixed: int
    reopened: int


class TrendsOut(ApiModel):
    range: TrendRange
    bucket: TrendBucket
    points: list[TrendPoint]


class CategoryOut(ApiModel):
    id: str  # "A05:2025"
    code: str  # "A05"
    name: str
    count: int
    highest_severity: Severity | None


class CweOut(ApiModel):
    id: str  # "CWE-89"
    name: str | None
    category: str | None  # the category code these findings fall under in this edition
    count: int
    highest_severity: Severity


class ComplianceOut(ApiModel):
    standard: ComplianceStandard
    edition: str  # "2021" | "2025"
    total: int  # active findings; equals the sum of the categories plus unmapped
    categories: list[CategoryOut]  # always all ten, in order, zero rows included
    cwes: list[CweOut]
    unmapped: int  # active findings in no category of this edition (UC-07 A3)
    without_cwe: int  # active findings that carry no CWE at all


class ExportFormat(StrEnum):
    PDF = "pdf"
    JSON = "json"


class ExportProject(ApiModel):
    id: str
    name: str
    organization: str


class ExportFilters(ApiModel):
    """Which findings the export lists. Summary and compliance always cover the whole project."""

    status: list[FindingStatus]
    severity: list[Severity]
    engine: list[Engine]
    owasp: list[str]
    owasp_edition: str
    type: list[str] = Field(default_factory=list)  # vulnerability types
    cwe: list[str] = Field(default_factory=list)  # "none" = findings without a CWE
    q: str | None = None  # text searched in the file path and endpoint
    scan: str | None = None  # only the findings this scan (id) reported


class ExportDocument(ApiModel):
    """The JSON export (FR-27). Field names are the same as in the API responses.
    Its JSON Schema is published in docs/report-export.schema.json."""

    schema_version: Literal["1.0"] = "1.0"
    generated_at: datetime
    project: ExportProject
    filters: ExportFilters
    summary: SummaryOut
    compliance: dict[str, ComplianceOut]  # "owasp2025" and "owasp2021"
    finding_count: int  # findings matching the filters
    truncated: bool  # True when more findings matched than one export holds
    findings: list[FindingOut]


class ExportedBy(ApiModel):
    id: ObjectIdStr
    name: str


class ExportRecordOut(ApiModel):
    """One past export (SRS class Report). The file itself is never stored."""

    id: ObjectIdStr
    format: ExportFormat
    generated_at: datetime
    generated_by: ExportedBy | None  # None if that account was deleted
    finding_count: int
    truncated: bool
