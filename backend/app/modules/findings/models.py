from datetime import datetime

from beanie import Document, PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import IndexModel

from app.shared.enums import Engine, FindingStatus, ScanScope, ScanSource, Severity
from app.shared.time import utcnow


class StatusChange(BaseModel):
    from_status: FindingStatus | None
    to_status: FindingStatus
    changed_at: datetime = Field(default_factory=utcnow)
    changed_by: PydanticObjectId | None = None  # None = changed automatically by a scan
    note: str | None = None


class FindingLocation(BaseModel):
    """Latest known place of a finding: a project-relative file (or its sha256: hash) and line,
    and/or the endpoint path and parameter name of a tested URL."""

    file: str | None = None
    line: int | None = None
    endpoint: str | None = None
    param: str | None = None


class Finding(Document):
    """A correlated, anonymized finding stored under a project (SRS: StoredFinding).

    The same vulnerability keeps the same ``fingerprint`` across scans (computed locally by the
    scanner from anonymized data), which is what makes history and trends possible.
    """

    project_id: PydanticObjectId
    org_id: PydanticObjectId
    fingerprint: str
    vulnerability_type: str
    severity: Severity
    severity_rank: int  # numeric copy of severity, for sorting
    cwe: str | None = None
    owasp_category: str | None = None  # OWASP Top 10:2021 category, e.g. "A03"; None = unmapped
    owasp_category_2025: str | None = None  # OWASP Top 10:2025 category, e.g. "A05"
    reporting_engines: list[Engine]
    rule_ids: list[str] = Field(default_factory=list)
    location: FindingLocation | None = None
    confidence_score: float | None = None
    status: FindingStatus = FindingStatus.OPEN
    first_seen_at: datetime
    last_seen_at: datetime
    first_submission_id: PydanticObjectId
    last_submission_id: PydanticObjectId
    status_history: list[StatusChange] = Field(default_factory=list)

    class Settings:
        name = "findings"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel(
                [("project_id", 1), ("fingerprint", 1)],
                unique=True,
                name="project_fingerprint_unique",
            ),
            IndexModel(
                [("project_id", 1), ("status", 1), ("severity_rank", -1)],
                name="project_status_severity",
            ),
            IndexModel([("project_id", 1), ("last_seen_at", -1)], name="project_last_seen"),
        ]


class ScanSubmission(Document):
    """One batch of anonymized findings received from a scanner (SRS: FindingsSubmission)."""

    project_id: PydanticObjectId
    org_id: PydanticObjectId
    api_key_id: PydanticObjectId
    received_at: datetime = Field(default_factory=utcnow)
    # The scanner's UUID for this scan (retries reuse it) and a hash of the payload, to answer a
    # retry with the first result and to refuse the same id for a different payload.
    client_submission_id: str | None = None
    payload_hash: str | None = None
    # False while the submission is being processed (a claim); only completed ones are listed.
    completed: bool = True
    schema_version: str
    source: ScanSource
    scope: ScanScope = ScanScope.FULL
    commit: str | None = None
    durations_ms: dict[str, int] = Field(default_factory=dict)  # per engine (NFR-13)
    engines: list[Engine]
    incomplete_engines: list[Engine] = Field(default_factory=list)
    scanner_version: str
    scan_started_at: datetime
    scan_finished_at: datetime
    total_findings: int
    severity_counts: dict[str, int]
    new_findings: int
    fixed_findings: int
    reopened_findings: int
    fingerprints: list[str]

    class Settings:
        name = "scan_submissions"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel([("project_id", 1), ("received_at", -1)], name="project_received"),
            IndexModel(
                [("project_id", 1), ("client_submission_id", 1)],
                unique=True,
                name="project_submission_unique",
                partialFilterExpression={"client_submission_id": {"$type": "string"}},
            ),
        ]
