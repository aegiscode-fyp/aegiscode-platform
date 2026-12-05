"""Ingest & store findings (DFD process 7.0, UC-04 steps 9-10, FR-12, FR-22, NFR-05, NFR-10).

For each scan:
* the submission is claimed by the scanner's ``submissionId`` first, so a retry of the same scan
  is answered with the first result and stores nothing twice;
* findings seen for the first time are created (status "open"); findings seen before are
  updated (last seen, severity, location); a finding that had been marked "fixed" and shows up
  again is re-opened;
* reporting engines are merged, never simply replaced: an engine that did not run (or ran with
  warnings, or in a partial scan) keeps its place on the finding;
* only a **full** scan marks open/confirmed findings "fixed": those that every engine able to
  report them re-checked completely, without reporting them;
* the ScanSubmission snapshot is completed for history and trends.

Each finding is written with one atomic pipeline update, so two scans of the same project
arriving at once cannot lose each other's engines. Every value from the payload is wrapped in
``$literal``: inside an update pipeline a string such as "$status" would otherwise be read as a
field reference.
"""

import contextlib
import hashlib
import logging
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from beanie import PydanticObjectId
from pymongo import ReturnDocument, UpdateOne
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import ConflictError, RetryLaterConflictError
from app.modules.api_keys.service import AuthenticatedProject
from app.modules.compliance.owasp import owasp_categories, resolve_cwe
from app.modules.findings.models import Finding, ScanSubmission, StatusChange
from app.modules.ingest.schemas import MAX_RULE_IDS, IngestFinding, IngestPayload, IngestResult
from app.modules.projects.repository import ProjectRepository
from app.modules.reports.snapshots import record_snapshot
from app.shared.enums import FindingStatus, ScanScope, Severity
from app.shared.time import utcnow

logger = logging.getLogger("aegiscode.ingest")

# A claim older than this belongs to a request that died (crash, restart); a retry may take over.
STALE_CLAIM = timedelta(minutes=10)
IN_PROGRESS_RETRY_SECONDS = 10


@dataclass(frozen=True, slots=True)
class IngestOutcome:
    result: IngestResult
    replayed: bool  # True: a retry of a submission that was already stored


def _lit(value: Any) -> dict[str, Any]:
    """A constant inside an aggregation expression (never interpreted as $field or $$var)."""
    return {"$literal": value}


def _history(
    from_status: FindingStatus | None, to_status: FindingStatus, note: str
) -> dict[str, Any]:
    return StatusChange(
        from_status=from_status, to_status=to_status, changed_by=None, note=note
    ).model_dump()


class IngestService:
    def __init__(self, projects: ProjectRepository) -> None:
        self.projects = projects

    async def ingest(self, auth: AuthenticatedProject, payload: IngestPayload) -> IngestOutcome:
        claim = await self._claim(auth, payload)
        if claim.completed:
            return IngestOutcome(_result(claim), replayed=True)
        try:
            result = await self._process(auth, payload, claim)
        except BaseException:
            # Release the claim so that a retry can process the scan again.
            with contextlib.suppress(Exception):
                await ScanSubmission.get_pymongo_collection().delete_one(
                    {"_id": claim.id, "completed": False}
                )
            raise
        return IngestOutcome(result, replayed=False)

    # ------------------------------------------------------------------ idempotency
    async def _claim(self, auth: AuthenticatedProject, payload: IngestPayload) -> ScanSubmission:
        """The new, not yet completed submission; or the completed one this request repeats."""
        project = auth.project
        assert project.id is not None  # noqa: S101
        assert auth.api_key.id is not None  # noqa: S101
        now = utcnow()
        client_id = str(payload.submission_id)
        digest = hashlib.sha256(payload.model_dump_json().encode()).hexdigest()
        scan = payload.scan
        severity_counts = Counter(f.severity.value for f in payload.findings)
        claim = ScanSubmission(
            project_id=project.id,
            org_id=project.org_id,
            api_key_id=auth.api_key.id,
            received_at=now,
            client_submission_id=client_id,
            payload_hash=digest,
            completed=False,
            schema_version=payload.schema_version,
            source=scan.source,
            scope=scan.scope,
            commit=scan.commit,
            durations_ms={engine.value: ms for engine, ms in scan.durations_ms.items()},
            engines=scan.engines,
            incomplete_engines=scan.incomplete_engines,
            scanner_version=scan.scanner_version,
            scan_started_at=scan.started_at,
            scan_finished_at=scan.finished_at,
            total_findings=len(payload.findings),
            severity_counts={s.value: severity_counts.get(s.value, 0) for s in Severity},
            new_findings=0,
            fixed_findings=0,
            reopened_findings=0,
            fingerprints=[],
        )
        try:
            await claim.insert()
            return claim
        except DuplicateKeyError:
            pass

        prior = await ScanSubmission.find_one(
            {"project_id": project.id, "client_submission_id": client_id}
        )
        if prior is None:  # the other attempt failed and released its claim just now
            raise _in_progress()
        if prior.payload_hash != digest:
            raise ConflictError(
                "This submissionId was already used for a different scan. "
                "Generate a new UUID for every scan and reuse it only for retries.",
                code="submission_id_reused",
            )
        if prior.completed:
            return prior
        if prior.received_at > now - STALE_CLAIM:
            raise _in_progress()
        # The request that claimed it died: take the claim over, unless another retry just did.
        taken = await ScanSubmission.get_pymongo_collection().find_one_and_update(
            {"_id": prior.id, "completed": False, "received_at": prior.received_at},
            {"$set": {"received_at": now}},
            return_document=ReturnDocument.AFTER,
        )
        if taken is None:
            raise _in_progress()
        resumed: ScanSubmission = ScanSubmission.model_validate(taken)
        return resumed

    # ------------------------------------------------------------------ processing
    async def _process(
        self, auth: AuthenticatedProject, payload: IngestPayload, claim: ScanSubmission
    ) -> IngestResult:
        project = auth.project
        assert project.id is not None  # noqa: S101
        assert claim.id is not None  # noqa: S101
        now = claim.received_at
        scan = payload.scan
        findings = Finding.get_pymongo_collection()
        fingerprints = [f.fingerprint for f in payload.findings]

        complete_engines = [e.value for e in scan.engines if e not in scan.incomplete_engines]
        # Engines whose silence counts: they re-checked the whole project without warnings.
        authoritative = complete_engines if scan.scope is ScanScope.FULL else []

        previous: dict[str, str] = {}
        if fingerprints:
            cursor = findings.find(
                {"project_id": project.id, "fingerprint": {"$in": fingerprints}},
                {"fingerprint": 1, "status": 1},
            )
            previous = {doc["fingerprint"]: doc["status"] async for doc in cursor}

        new_count = 0
        if payload.findings:
            operations = [
                UpdateOne(
                    {"project_id": project.id, "fingerprint": item.fingerprint},
                    _upsert_pipeline(item, project.org_id, claim.id, now, authoritative),
                    upsert=True,
                )
                for item in payload.findings
            ]
            written = await findings.bulk_write(operations, ordered=False)
            new_count = written.upserted_count
        reopened_count = sum(
            1 for fp in fingerprints if previous.get(fp) == FindingStatus.FIXED.value
        )

        fixed_count = 0
        if authoritative:
            fixed = await findings.update_many(
                {
                    "project_id": project.id,
                    "fingerprint": {"$nin": fingerprints},
                    "status": {"$in": [FindingStatus.OPEN.value, FindingStatus.CONFIRMED.value]},
                    # every engine of the finding re-checked everything, and none reported it
                    "reporting_engines": {"$not": {"$elemMatch": {"$nin": authoritative}}},
                },
                {
                    "$set": {"status": FindingStatus.FIXED.value},
                    "$push": {
                        "status_history": _history(
                            None, FindingStatus.FIXED, "No longer reported by a scan"
                        )
                    },
                },
            )
            fixed_count = fixed.modified_count

        await ScanSubmission.get_pymongo_collection().update_one(
            {"_id": claim.id},
            {
                "$set": {
                    "completed": True,
                    "new_findings": new_count,
                    "fixed_findings": fixed_count,
                    "reopened_findings": reopened_count,
                    "fingerprints": fingerprints,
                }
            },
        )
        await self.projects.touch_last_scan(project.id, now)
        await record_snapshot(
            project.id,
            project.org_id,
            "scan",
            submission_id=claim.id,
            new=new_count,
            fixed=fixed_count,
            reopened=reopened_count,
        )

        logger.info(
            "ingest project=%s submission=%s scope=%s received=%d new=%d fixed=%d reopened=%d",
            project.id,
            claim.id,
            scan.scope.value,
            len(fingerprints),
            new_count,
            fixed_count,
            reopened_count,
        )
        return IngestResult(
            submission_id=str(payload.submission_id),
            received=len(fingerprints),
            new=new_count,
            fixed=fixed_count,
            reopened=reopened_count,
        )


def _upsert_pipeline(
    item: IngestFinding,
    org_id: PydanticObjectId,
    submission_id: PydanticObjectId,
    now: datetime,
    authoritative: list[str],
) -> list[dict[str, Any]]:
    """One atomic create-or-update of a finding (an update pipeline, so it can merge)."""
    cwe = resolve_cwe(item.cwe, item.vulnerability_type)
    owasp = owasp_categories(cwe, item.vulnerability_type, item.owasp)
    reported = [e.value for e in item.reporting_engines]
    is_new = {"$eq": [{"$type": "$status"}, "missing"]}
    # A new finding, or a fixed one reported again, is (re)opened. Dismissed/confirmed stay.
    opens = {"$eq": [{"$ifNull": ["$status", FindingStatus.FIXED.value]}, "fixed"]}

    fields: dict[str, Any] = {
        "org_id": {"$ifNull": ["$org_id", _lit(org_id)]},
        "vulnerability_type": _lit(item.vulnerability_type),
        "severity": _lit(item.severity.value),
        "severity_rank": _lit(item.severity.rank),
        "cwe": _lit(cwe),
        "owasp_category": _lit(owasp["2021"]),
        "owasp_category_2025": _lit(owasp["2025"]),
        "confidence_score": _lit(item.confidence_score),
        "first_seen_at": {"$ifNull": ["$first_seen_at", _lit(now)]},
        "first_submission_id": {"$ifNull": ["$first_submission_id", _lit(submission_id)]},
        "last_seen_at": _lit(now),
        "last_submission_id": _lit(submission_id),
        # Engines that re-checked everything are taken from this report; the others are kept.
        "reporting_engines": {
            "$sortArray": {
                "input": {
                    "$setUnion": [
                        {
                            "$setDifference": [
                                {"$ifNull": ["$reporting_engines", []]},
                                _lit(authoritative),
                            ]
                        },
                        _lit(reported),
                    ]
                },
                "sortBy": 1,
            }
        },
        "status": {"$cond": [opens, FindingStatus.OPEN.value, "$status"]},
        "status_history": {
            "$switch": {
                "branches": [
                    {
                        "case": is_new,
                        "then": _lit(
                            [_history(None, FindingStatus.OPEN, "First reported by a scan")]
                        ),
                    },
                    {
                        "case": opens,
                        "then": {
                            "$concatArrays": [
                                {"$ifNull": ["$status_history", []]},
                                _lit(
                                    [
                                        _history(
                                            FindingStatus.FIXED,
                                            FindingStatus.OPEN,
                                            "Reported again",
                                        )
                                    ]
                                ),
                            ]
                        },
                    },
                ],
                "default": "$status_history",
            }
        },
    }
    if item.location is not None:
        # Update the part that was reported (code and/or endpoint); keep the other part.
        parts: dict[str, Any] = {}
        if item.location.file is not None:
            parts |= {"file": item.location.file, "line": item.location.line}
        if item.location.endpoint is not None:
            parts |= {"endpoint": item.location.endpoint, "param": item.location.param}
        fields["location"] = {"$mergeObjects": [{"$ifNull": ["$location", {}]}, _lit(parts)]}

    stages: list[dict[str, Any]] = [{"$set": fields}]
    if item.rule_ids:
        # Replace the rule ids when every engine of the finding re-checked it; otherwise add the
        # new ones in front of the ones other engines reported before.
        stages.append(
            {
                "$set": {
                    "rule_ids": {
                        "$cond": [
                            {"$setIsSubset": ["$reporting_engines", _lit(authoritative)]},
                            _lit(item.rule_ids),
                            {
                                "$slice": [
                                    {
                                        "$concatArrays": [
                                            _lit(item.rule_ids),
                                            {
                                                "$filter": {
                                                    "input": {"$ifNull": ["$rule_ids", []]},
                                                    "cond": {
                                                        "$not": [
                                                            {"$in": ["$$this", _lit(item.rule_ids)]}
                                                        ]
                                                    },
                                                }
                                            },
                                        ]
                                    },
                                    MAX_RULE_IDS,
                                ]
                            },
                        ]
                    }
                }
            }
        )
    return stages


def _in_progress() -> RetryLaterConflictError:
    return RetryLaterConflictError(
        "This submission is still being processed. Retry with the same submissionId.",
        code="submission_in_progress",
        retry_after_seconds=IN_PROGRESS_RETRY_SECONDS,
    )


def _result(submission: ScanSubmission) -> IngestResult:
    return IngestResult(
        submission_id=submission.client_submission_id or str(submission.id),
        received=submission.total_findings,
        new=submission.new_findings,
        fixed=submission.fixed_findings,
        reopened=submission.reopened_findings,
    )
