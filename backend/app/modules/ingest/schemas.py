"""The ingest contract (schema "1.0", contract revision 1.1). See docs/ingest-contract.md.

Zero-upload by construction: every field is an enum, a number, a timestamp or a string with a
strict pattern. There is deliberately no free-text field (no message, code snippet, query
string, request data or stack trace), and unknown fields are rejected, so source code cannot be
smuggled in. The only places are a finding's location (a project-relative file path and line, or
an endpoint path and parameter name; SRS FR-10 as revised), and the path may be sent hashed.
"""

import re
import unicodedata
from datetime import timedelta
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, AwareDatetime, Field, StringConstraints, model_validator

from app.modules.compliance.owasp import parse_owasp_ref
from app.shared.enums import Engine, ScanScope, ScanSource, Severity
from app.shared.schemas import ApiModel, InputModel
from app.shared.time import utcnow

MAX_FINDINGS = 10_000
MAX_RULE_IDS = 10
MAX_PATH_LENGTH = 512
_CLOCK_SKEW = timedelta(minutes=5)

_HASHED = re.compile(r"^sha256:[a-f0-9]{64}$")
# RFC 3986 path characters, plus {} for route templates such as /users/{id}. No "?", "#",
# spaces or quotes: the query string and fragment are never sent.
_ENDPOINT = re.compile(r"^/[A-Za-z0-9\-._~%!$&'()*+,;=:@/{}]{0,511}$")
_WINDOWS_DRIVE = re.compile(r"^[A-Za-z]:")

Fingerprint = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]
# 128: DAST findings are named after the ZAP alert, e.g. the X-Powered-By header alert becomes
# "server-leaks-information-via-x-powered-by-http-response-header-field-s" (71 characters).
VulnerabilityType = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,127}$")]
Cwe = Annotated[str, StringConstraints(pattern=r"^CWE-[1-9][0-9]{0,4}$")]
ScannerVersion = Annotated[str, StringConstraints(pattern=r"^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$")]
# A full git object id: SHA-1 (40) or SHA-256 (64). Abbreviated ids are ambiguous.
CommitSha = Annotated[str, StringConstraints(pattern=r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")]
# A Semgrep rule id (aegiscode.javascript.sql-injection.tainted-query) or a ZAP plugin (zap-40018).
RuleId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")]
OwaspRef = Annotated[str, StringConstraints(pattern=r"^A(?:0[1-9]|10):(?:2021|2025)$")]
ParamName = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_.\-\[\]:@]{1,128}$")]
EngineList = Annotated[list[Engine], Field(min_length=1, max_length=3)]


def _project_path(value: str) -> str:
    """A path relative to the project root ("src/routes/users.js"), or its hash in strict mode."""
    if value.startswith("sha256:"):
        if not _HASHED.fullmatch(value):
            raise ValueError("a hashed path must be sha256:<64 lowercase hex characters>")
        return value
    if not value or len(value) > MAX_PATH_LENGTH:
        raise ValueError(f"must be 1 to {MAX_PATH_LENGTH} characters")
    # Control and invisible format characters (e.g. right-to-left overrides) could make a path
    # display as something else in the dashboard.
    if any(unicodedata.category(char).startswith("C") for char in value):
        raise ValueError("must not contain control or invisible characters")
    if "\\" in value:
        raise ValueError("use forward slashes")
    if value.startswith(("/", "~")) or _WINDOWS_DRIVE.match(value):
        raise ValueError("must be relative to the project root, not an absolute path")
    if any(part in {"", ".", ".."} for part in value.split("/")):
        raise ValueError("must not contain empty, '.' or '..' segments")
    return value


def _endpoint(value: str) -> str:
    """The path of a tested URL ("/products"), without origin, query string or fragment."""
    if _HASHED.fullmatch(value):
        return value
    if not _ENDPOINT.fullmatch(value) or value.startswith("//"):
        raise ValueError(
            "must be a URL path such as /products: no scheme, host, query string or fragment"
        )
    return value


ProjectPath = Annotated[str, AfterValidator(_project_path)]
Endpoint = Annotated[str, AfterValidator(_endpoint)]


def _unique[T](values: list[T], what: str) -> list[T]:
    if len(set(values)) != len(values):
        raise ValueError(f"{what} must not contain duplicates")
    return values


class IngestLocation(InputModel):
    """Where to fix it. SAST/IAST: file (+ line). DAST: endpoint (+ param). A correlated finding
    reported by both kinds of engines may carry both."""

    file: ProjectPath | None = None
    line: Annotated[int, Field(ge=1, le=10_000_000)] | None = None
    endpoint: Endpoint | None = None
    param: ParamName | None = None

    @model_validator(mode="after")
    def _check(self) -> IngestLocation:
        if self.file is None and self.endpoint is None:
            raise ValueError("location needs a file or an endpoint")
        if self.line is not None and self.file is None:
            raise ValueError("line needs a file")
        if self.param is not None and self.endpoint is None:
            raise ValueError("param needs an endpoint")
        return self


class IngestFinding(InputModel):
    fingerprint: Fingerprint
    vulnerability_type: VulnerabilityType
    severity: Severity
    reporting_engines: EngineList
    confidence_score: float | None = Field(default=None, ge=0, le=1)
    cwe: Cwe | None = None
    location: IngestLocation | None = None
    rule_ids: Annotated[list[RuleId], Field(max_length=MAX_RULE_IDS)] = Field(default_factory=list)
    # The rule's own categories, e.g. ["A03:2021", "A05:2025"]. Used when the CWE is in no list.
    owasp: Annotated[list[OwaspRef], Field(max_length=2)] = Field(default_factory=list)

    @model_validator(mode="after")
    def _check(self) -> IngestFinding:
        _unique(self.reporting_engines, "reportingEngines")
        _unique(self.rule_ids, "ruleIds")
        editions = [ref.split(":")[1] for ref in self.owasp if parse_owasp_ref(ref)]
        _unique(editions, "owasp (one category per edition)")
        return self


class IngestScan(InputModel):
    started_at: AwareDatetime
    finished_at: AwareDatetime
    source: ScanSource
    # "partial": only part of the project was scanned (one folder, one file, some endpoints).
    # Its findings are stored, but nothing it did not report is marked fixed.
    scope: ScanScope
    engines: EngineList
    # Engines that finished with warnings (a file not parsed, no page reachable, ...). Their
    # findings are stored, but nothing they did not report is marked fixed.
    incomplete_engines: Annotated[list[Engine], Field(max_length=3)] = Field(default_factory=list)
    scanner_version: ScannerVersion
    commit: CommitSha | None = None
    # How long each engine ran, in milliseconds (NFR-13). Keys must be engines of this scan.
    durations_ms: dict[Engine, Annotated[int, Field(ge=0, le=86_400_000)]] = Field(
        default_factory=dict
    )

    @model_validator(mode="after")
    def _check(self) -> IngestScan:
        _unique(self.engines, "engines")
        _unique(self.incomplete_engines, "incompleteEngines")
        if not set(self.incomplete_engines) <= set(self.engines):
            raise ValueError("incompleteEngines must be engines that ran in this scan")
        if not set(self.durations_ms) <= set(self.engines):
            raise ValueError("durationsMs must only list engines that ran in this scan")
        if self.finished_at < self.started_at:
            raise ValueError("finishedAt must not be before startedAt")
        if self.finished_at > utcnow() + _CLOCK_SKEW:
            raise ValueError("finishedAt is in the future")
        return self


class IngestPayload(InputModel):
    schema_version: Literal["1.0"]
    # Generated by the scanner (a UUID) once per scan and reused for every retry of it: the
    # platform stores a submission only once (NFR-10).
    submission_id: UUID
    scan: IngestScan
    findings: Annotated[list[IngestFinding], Field(max_length=MAX_FINDINGS)]

    @model_validator(mode="after")
    def _check(self) -> IngestPayload:
        fingerprints = [f.fingerprint for f in self.findings]
        if len(set(fingerprints)) != len(fingerprints):
            raise ValueError("each finding fingerprint must be unique within a scan")
        scan_engines = set(self.scan.engines)
        for finding in self.findings:
            if not set(finding.reporting_engines) <= scan_engines:
                raise ValueError("reportingEngines must be engines that ran in this scan")
        return self


class IngestResult(ApiModel):
    submission_id: str  # the scanner's UUID, echoed back
    received: int
    new: int
    fixed: int
    reopened: int
