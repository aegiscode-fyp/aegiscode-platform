"""Contract revision 1.1: location, scope, submissionId (retries), engine merge, commit, ruleIds,
OWASP 2021 + 2025 and the ingest rate limit."""

import copy
import hashlib
from collections.abc import Awaitable, Callable
from datetime import timedelta
from typing import Any

import httpx
import pytest
from beanie import PydanticObjectId

from app.core import rate_limit as limits
from app.modules.findings.models import ScanSubmission
from app.modules.ingest import service as ingest_service
from app.modules.ingest.schemas import IngestPayload
from app.shared.enums import Engine, ScanScope, ScanSource
from app.shared.time import utcnow
from tests.conftest import SignedInUser
from tests.test_ingest_findings import INGEST, finding, fp, payload, setup_project
from tests.test_organizations import create_project

MakeUser = Callable[[str], Awaitable[SignedInUser]]
Scanner = Callable[[str], httpx.AsyncClient]
HASHED_PATH = "sha256:" + "ab" * 32
COMMIT = "3f786850e387550fdab836ed7e6dc881de23001b"


def located(name: str, location: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
    item = finding(name, **kwargs)
    item["location"] = location
    return item


async def items_by_fp(
    user: SignedInUser, project_id: str, **params: str
) -> dict[str, dict[str, Any]]:
    response = await user.client.get(f"/api/v1/projects/{project_id}/findings", params=params)
    assert response.status_code == 200, response.text
    return {i["fingerprint"]: i for i in response.json()["items"]}


# ------------------------------------------------------------------ 1. location
async def test_locations_are_stored_and_follow_the_latest_scan(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    first = [
        located("sqli", {"file": "src/routes/users.js", "line": 42}),
        located("xss", {"endpoint": "/products", "param": "search"}, vtype="xss", engines=["DAST"]),
        located("secret", {"file": HASHED_PATH, "line": 7}, vtype="hardcoded-secret", cwe=None),
        finding("old-style"),  # location is optional
    ]
    async with scanner(key) as c:
        response = await c.post(INGEST, json=payload(first, engines=["SAST", "DAST"]))
        assert response.status_code == 201, response.text
        items = await items_by_fp(alice, project_id)
        assert items[fp("sqli")]["location"] == {
            "file": "src/routes/users.js",
            "line": 42,
            "endpoint": None,
            "param": None,
        }
        assert items[fp("xss")]["location"] == {
            "file": None,
            "line": None,
            "endpoint": "/products",
            "param": "search",
        }
        assert items[fp("secret")]["location"]["file"] == HASHED_PATH  # strict mode
        assert items[fp("old-style")]["location"] is None

        # Code moved down three lines; the XSS finding is sent without a location this time.
        second = [
            located("sqli", {"file": "src/routes/users.js", "line": 45}),
            finding("xss", vtype="xss", engines=["DAST"]),
        ]
        await c.post(INGEST, json=payload(second, engines=["SAST", "DAST"], scope="partial"))
    items = await items_by_fp(alice, project_id)
    assert items[fp("sqli")]["location"]["line"] == 45
    assert items[fp("xss")]["location"]["endpoint"] == "/products"  # kept


async def test_correlated_finding_keeps_both_parts_of_its_location(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    both = {"file": "src/db.js", "line": 12, "endpoint": "/search", "param": "q"}
    async with scanner(key) as c:
        await c.post(
            INGEST,
            json=payload([located("sqli", both, engines=["SAST", "DAST"])], ["SAST", "DAST"]),
        )
        # A SAST-only scan reports the new line: the endpoint part stays.
        sast_only = located("sqli", {"file": "src/db.js", "line": 14})
        await c.post(INGEST, json=payload([sast_only], engines=["SAST"]))
    item = (await items_by_fp(alice, project_id))[fp("sqli")]
    assert item["location"] == {
        "file": "src/db.js",
        "line": 14,
        "endpoint": "/search",
        "param": "q",
    }


async def test_location_values_are_never_read_as_database_expressions(
    make_user: MakeUser, scanner: Scanner
) -> None:
    """Findings are written with an update pipeline, where "$status" would be a field reference."""
    alice, _, project_id, key = await setup_project(make_user)
    tricky = [
        located("a", {"file": "$status", "line": 1}),
        located("b", {"file": "$$ROOT/x.js"}),
        located("c", {"endpoint": "/$where/{id}", "param": "id"}, engines=["DAST"]),
    ]
    async with scanner(key) as c:
        response = await c.post(INGEST, json=payload(tricky, engines=["SAST", "DAST"]))
        assert response.status_code == 201, response.text
    items = await items_by_fp(alice, project_id)
    assert items[fp("a")]["location"]["file"] == "$status"
    assert items[fp("b")]["location"]["file"] == "$$ROOT/x.js"
    assert items[fp("c")]["location"]["endpoint"] == "/$where/{id}"


@pytest.mark.parametrize(
    "location",
    [
        {"file": "/home/me/app/src/a.js"},  # absolute
        {"file": "C:/Users/me/app/a.js"},
        {"file": "~/app/a.js"},
        {"file": "../secrets/a.js"},
        {"file": "src/../../etc/passwd"},
        {"file": "src/./a.js"},
        {"file": "src//a.js"},
        {"file": "src\\routes\\a.js"},
        {"file": "src/a.js\nconst password = 'hunter2'"},  # control character
        {"file": "src/\u202egnp.js"},  # right-to-left override (display spoofing)
        {"file": "sha256:abc"},
        {"file": ""},
        {"file": "a" * 513},
        {"file": "a.js", "line": 0},
        {"file": "a.js", "column": 4},
        {"file": "a.js", "code": "db.query('SELECT * FROM users')"},
        {"endpoint": "http://localhost:3000/products"},
        {"endpoint": "/products?search=hunter2"},
        {"endpoint": "/products#top"},
        {"endpoint": "//evil.example/x"},
        {"endpoint": "/a b"},
        {"endpoint": "/search", "param": "q=hunter2"},
        {"endpoint": "/search", "param": "q value"},
        {"endpoint": "/search", "param": "$where"},
        {},
        {"line": 3},
        {"file": "a.js", "param": "q"},
        "src/a.js:42",
    ],
)
async def test_bad_locations_are_rejected(
    make_user: MakeUser, scanner: Scanner, location: Any
) -> None:
    _, _, _, key = await setup_project(make_user)
    body = payload([located("a", location)])
    async with scanner(key) as c:
        response = await c.post(INGEST, json=body)
    assert response.status_code == 422, response.text
    assert "hunter2" not in response.text  # rejected input is never echoed
    assert "SELECT" not in response.text


# ------------------------------------------------------------------ other new fields: validation
@pytest.mark.parametrize(
    "mutate",
    [
        lambda p: p["scan"].pop("scope"),
        lambda p: p["scan"].update({"scope": "folder"}),
        lambda p: p.pop("submissionId"),
        lambda p: p.update({"submissionId": "scan-1"}),
        lambda p: p.update({"submissionId": {"$ne": None}}),
        lambda p: p["scan"].update({"commit": "3f78685"}),  # abbreviated
        lambda p: p["scan"].update({"commit": COMMIT.upper()}),
        lambda p: p["scan"].update({"commit": "main"}),
        lambda p: p["scan"].update({"branch": "feature/login"}),
        lambda p: p["findings"][0].update({"ruleIds": [f"rule-{i}" for i in range(11)]}),
        lambda p: p["findings"][0].update({"ruleIds": ["zap-40018", "zap-40018"]}),
        lambda p: p["findings"][0].update({"ruleIds": ["rules/../../etc/passwd"]}),
        lambda p: p["findings"][0].update({"ruleIds": ["SQL injection in users.js"]}),
        lambda p: p["findings"][0].update({"owasp": ["A11:2021"]}),
        lambda p: p["findings"][0].update({"owasp": ["A03:2021 - Injection"]}),
        lambda p: p["findings"][0].update({"owasp": ["A03:2021", "A01:2021"]}),  # 2x 2021
        lambda p: p["findings"][0].update({"owasp": ["A03:2017"]}),
        lambda p: p["scan"].update({"durationsMs": {"DAST": 1000}}),  # DAST did not run
        lambda p: p["scan"].update({"durationsMs": {"SAST": -1}}),
        lambda p: p["scan"].update({"durationsMs": {"SAST": "2.7s"}}),
    ],
)
async def test_new_fields_are_validated(
    make_user: MakeUser, scanner: Scanner, mutate: Callable[[dict[str, Any]], None]
) -> None:
    _, _, _, key = await setup_project(make_user)
    body = payload([finding("a")])
    mutate(body)
    async with scanner(key) as c:
        response = await c.post(INGEST, json=body)
    assert response.status_code == 422, response.text


# ------------------------------------------------------------------ 2. scope + 5. commit
async def test_partial_scan_never_marks_findings_fixed(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    base = f"/api/v1/projects/{project_id}"
    async with scanner(key) as c:
        await c.post(INGEST, json=payload([finding("sqli"), finding("xss", vtype="xss")]))
        # Scanning one folder finds only the SQL injection: the XSS elsewhere is not "fixed".
        partial = payload([finding("sqli")], scope="partial")
        partial["scan"]["commit"] = COMMIT
        partial["scan"]["durationsMs"] = {"SAST": 2710}
        response = await c.post(INGEST, json=partial)
        assert response.status_code == 201, response.text
        assert response.json()["fixed"] == 0
        assert {i["status"] for i in (await items_by_fp(alice, project_id)).values()} == {"open"}
        # A full scan that no longer reports the XSS does close it.
        assert (await c.post(INGEST, json=payload([finding("sqli")]))).json()["fixed"] == 1

    scans = (await alice.client.get(f"{base}/scans")).json()["items"]
    assert [(s["scope"], s["commit"], s["durationsMs"]) for s in scans] == [
        ("full", None, {}),
        ("partial", COMMIT, {"SAST": 2710}),
        ("full", None, {}),
    ]


# ------------------------------------------------------------------ 3. submissionId
async def test_retry_with_the_same_submission_id_is_stored_once(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    base = f"/api/v1/projects/{project_id}"
    body = payload([finding("sqli"), finding("xss", vtype="xss", cwe="CWE-79")])
    async with scanner(key) as c:
        first = await c.post(INGEST, json=body)
        retry = await c.post(INGEST, json=body)
        assert first.status_code == retry.status_code == 201
        assert first.json()["submissionId"] == body["submissionId"]
        assert (
            first.json()
            == retry.json()
            == {
                "submissionId": body["submissionId"],
                "received": 2,
                "new": 2,
                "fixed": 0,
                "reopened": 0,
            }
        )
        assert "idempotent-replayed" not in first.headers
        assert retry.headers["idempotent-replayed"] == "true"

        # The same id for a different scan is refused, and that scan is not processed.
        other = copy.deepcopy(body)
        other["findings"] = []
        reused = await c.post(INGEST, json=other)
        assert reused.status_code == 409
        assert reused.json()["error"]["code"] == "submission_id_reused"

    assert (await alice.client.get(f"{base}/scans")).json()["total"] == 1
    items = await items_by_fp(alice, project_id)
    assert {i["status"] for i in items.values()} == {"open"}
    detail = (await alice.client.get(f"{base}/findings/{items[fp('sqli')]['id']}")).json()
    assert detail["timesSeen"] == 1


async def test_same_submission_id_in_another_project_is_independent(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, _, key = await setup_project(make_user)
    other_project = await create_project(alice, org_id, "second-app")
    other_key = (await alice.client.post(f"/api/v1/projects/{other_project}/api-key")).json()["key"]
    body = payload([finding("sqli")])
    async with scanner(key) as c:
        assert (await c.post(INGEST, json=body)).json()["new"] == 1
    async with scanner(other_key) as c:
        response = await c.post(INGEST, json=body)
    assert response.json()["new"] == 1
    assert "idempotent-replayed" not in response.headers


async def test_retry_waits_for_a_running_attempt_and_takes_over_a_dead_one(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    body = payload([finding("sqli")])
    validated = IngestPayload.model_validate(body)
    claim = ScanSubmission(
        project_id=PydanticObjectId(project_id),
        org_id=PydanticObjectId(org_id),
        api_key_id=PydanticObjectId(),
        client_submission_id=body["submissionId"],
        payload_hash=hashlib.sha256(validated.model_dump_json().encode()).hexdigest(),
        completed=False,
        schema_version="1.0",
        source=ScanSource.CLI,
        scope=ScanScope.FULL,
        engines=[Engine.SAST],
        scanner_version="0.1.0",
        scan_started_at=validated.scan.started_at,
        scan_finished_at=validated.scan.finished_at,
        total_findings=1,
        severity_counts={},
        new_findings=0,
        fixed_findings=0,
        reopened_findings=0,
        fingerprints=[],
    )
    await claim.insert()
    base = f"/api/v1/projects/{project_id}"
    async with scanner(key) as c:
        busy = await c.post(INGEST, json=body)
        assert busy.status_code == 409
        assert busy.json()["error"]["code"] == "submission_in_progress"
        assert busy.headers["retry-after"] == "10"
        # The claim is not a scan yet.
        assert (await alice.client.get(f"{base}/scans")).json()["total"] == 0

        # The first attempt died long ago: the retry takes over and completes the submission.
        claim.received_at = utcnow() - ingest_service.STALE_CLAIM - timedelta(seconds=1)
        await claim.save()
        retry = await c.post(INGEST, json=body)
        assert retry.status_code == 201, retry.text
        assert retry.json()["new"] == 1
    scans = (await alice.client.get(f"{base}/scans")).json()
    assert scans["total"] == 1
    assert scans["items"][0]["id"] == str(claim.id)


async def test_failed_attempt_releases_its_claim(
    make_user: MakeUser, scanner: Scanner, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, _, _, key = await setup_project(make_user)
    body = payload([finding("sqli")])

    async def database_went_away(*args: object, **kwargs: object) -> None:
        raise RuntimeError("database went away")

    with monkeypatch.context() as patch:
        patch.setattr(ingest_service.IngestService, "_process", database_went_away)
        async with scanner(key) as c:
            with pytest.raises(RuntimeError):
                await c.post(INGEST, json=body)
    async with scanner(key) as c:
        retry = await c.post(INGEST, json=body)
    assert retry.status_code == 201, retry.text
    assert retry.json()["new"] == 1
    assert "idempotent-replayed" not in retry.headers


# ------------------------------------------------------------------ 4. engines merge
async def test_reporting_engines_are_merged_not_replaced(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, _, project_id, key = await setup_project(make_user)

    async def engines_after(body: dict[str, Any]) -> list[str]:
        async with scanner(key) as c:
            response = await c.post(INGEST, json=body)
            assert response.status_code == 201, response.text
        item = (await items_by_fp(alice, project_id))[fp("sqli")]
        assert item["status"] == "open"
        return item["reportingEngines"]

    both = finding("sqli", engines=["SAST", "DAST"])
    assert await engines_after(payload([both], engines=["SAST", "DAST"])) == ["DAST", "SAST"]
    # SAST-only scan: DAST did not run, so it cannot take DAST off the finding.
    assert await engines_after(payload([finding("sqli")], engines=["SAST"])) == ["DAST", "SAST"]
    # Both ran, but the scan was partial or DAST had warnings: still nothing is taken off.
    partial = payload([finding("sqli")], engines=["SAST", "DAST"], scope="partial")
    assert await engines_after(partial) == ["DAST", "SAST"]
    warned = payload([finding("sqli")], engines=["SAST", "DAST"])
    warned["scan"]["incompleteEngines"] = ["DAST"]
    assert await engines_after(warned) == ["DAST", "SAST"]
    # A full scan in which DAST ran completely and no longer saw it: only SAST remains.
    assert await engines_after(payload([finding("sqli")], engines=["SAST", "DAST"])) == ["SAST"]


# ------------------------------------------------------------------ 6. ruleIds
async def test_rule_ids_are_stored_and_merged(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    tainted, knex = (
        "aegiscode.javascript.sql-injection.tainted-query",
        "aegiscode.javascript.sql-injection.knex-raw",
    )
    both = finding("sqli", engines=["SAST", "DAST"])
    both["ruleIds"] = [tainted, "zap-40018"]
    sast = finding("sqli")
    sast["ruleIds"] = [knex]

    async def rule_ids() -> list[str]:
        return (await items_by_fp(alice, project_id))[fp("sqli")]["ruleIds"]

    async with scanner(key) as c:
        await c.post(INGEST, json=payload([both], engines=["SAST", "DAST"]))
        assert await rule_ids() == [tainted, "zap-40018"]
        # SAST-only: its rule is added in front, ZAP's stays.
        await c.post(INGEST, json=payload([sast], engines=["SAST"]))
        assert await rule_ids() == [knex, tainted, "zap-40018"]
        # Without ruleIds nothing changes.
        await c.post(INGEST, json=payload([finding("sqli")], engines=["SAST"]))
        assert await rule_ids() == [knex, tainted, "zap-40018"]
        # Both engines re-checked everything: their report replaces the list.
        await c.post(INGEST, json=payload([both], engines=["SAST", "DAST"]))
        assert await rule_ids() == [tainted, "zap-40018"]


# ------------------------------------------------------------------ 7. OWASP 2021 + 2025
async def test_findings_are_mapped_to_owasp_2021_and_2025(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    # The CWE table wins (plan B5/B7); the rule's categories fill in where the CWE is unlisted.
    jwt = finding("jwt", "high", "insecure-auth-config", cwe="CWE-347")
    jwt["owasp"] = ["A07:2021", "A07:2025"]
    declared = finding("iv-declared", "medium", "unknown", cwe="CWE-1204")
    declared["owasp"] = ["A02:2021", "A04:2025"]
    findings = [
        finding("sqli"),
        finding("ssrf", vtype="ssrf", cwe="CWE-918"),
        finding("csp", "medium", "content-security-policy-csp-header-not-set", ["DAST"], "CWE-693"),
        finding("iv", "medium", "weak-crypto", cwe="CWE-1204"),
        finding("nosql", vtype="nosql-injection", cwe="CWE-943"),
        jwt,
        declared,
        finding("odd", "low", "unknown", cwe=None),
    ]
    async with scanner(key) as c:
        response = await c.post(INGEST, json=payload(findings, engines=["SAST", "DAST"]))
        assert response.status_code == 201, response.text
    items = await items_by_fp(alice, project_id)
    mapped = {
        name: (items[fp(name)]["owaspCategory"], items[fp(name)]["owaspCategory2025"])
        for name in ["sqli", "ssrf", "csp", "iv", "nosql", "jwt", "iv-declared", "odd"]
    }
    assert mapped == {
        "sqli": ("A03", "A05"),
        "ssrf": ("A10", "A01"),  # SSRF moved into Broken Access Control in 2025
        "csp": ("A05", "A06"),  # CWE-693 is listed under A06:2025 Insecure Design
        "iv": ("A02", "A04"),
        "nosql": ("A03", "A05"),
        "jwt": ("A02", "A04"),  # official lists put CWE-347 under Cryptographic Failures
        "iv-declared": ("A02", "A04"),  # CWE-1204 is unlisted: the rule's categories are used
        "odd": (None, None),
    }
    assert items[fp("sqli")]["owaspLabel"] == "A03:2021 Injection"
    assert items[fp("sqli")]["owaspLabel2025"] == "A05:2025 Injection"

    a05_2025 = await items_by_fp(alice, project_id, owasp="A05", owaspEdition="2025")
    assert set(a05_2025) == {fp("sqli"), fp("nosql")}
    a05_default = await items_by_fp(alice, project_id, owasp="A05")
    assert set(a05_default) == set(a05_2025)  # 2025 is the default edition (plan F7)
    a05_2021 = await items_by_fp(alice, project_id, owasp="A05", owaspEdition="2021")
    assert set(a05_2021) == {fp("csp")}
    bad = await alice.client.get(
        f"/api/v1/projects/{project_id}/findings", params={"owaspEdition": "2017"}
    )
    assert bad.status_code == 422


# ------------------------------------------------------------------ 8. rate limit
def test_ingest_allows_300_submissions_per_key_per_hour() -> None:
    assert (limits.INGEST_PER_KEY.max_requests, limits.INGEST_PER_KEY.window_seconds) == (
        300,
        3600,
    )
