"""Ingest (scanner -> platform) and findings (dashboard) end to end."""

import hashlib
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from tests.conftest import SignedInUser
from tests.test_organizations import add_member, create_org, create_project

MakeUser = Callable[[str], Awaitable[SignedInUser]]
INGEST = "/api/v1/ingest"


def fp(name: str) -> str:
    return hashlib.sha256(name.encode()).hexdigest()


def finding(
    name: str,
    severity: str = "high",
    vtype: str = "sql-injection",
    engines: list[str] | None = None,
    cwe: str | None = "CWE-89",
) -> dict[str, Any]:
    item: dict[str, Any] = {
        "fingerprint": fp(name),
        "vulnerabilityType": vtype,
        "severity": severity,
        "reportingEngines": engines or ["SAST"],
        "confidenceScore": 0.9,
    }
    if cwe:
        item["cwe"] = cwe
    return item


def payload(
    findings: list[dict[str, Any]],
    engines: list[str] | None = None,
    source: str = "cli",
    scope: str = "full",
) -> dict[str, Any]:
    now = datetime.now(UTC)
    return {
        "schemaVersion": "1.0",
        "submissionId": str(uuid.uuid4()),
        "scan": {
            "startedAt": (now - timedelta(minutes=2)).isoformat(),
            "finishedAt": now.isoformat(),
            "source": source,
            "scope": scope,
            "engines": engines or ["SAST"],
            "scannerVersion": "0.1.0",
        },
        "findings": findings,
    }


async def setup_project(make_user: MakeUser) -> tuple[SignedInUser, str, str, str]:
    alice = await make_user("alice@example.com")
    org_id = await create_org(alice)
    project_id = await create_project(alice, org_id)
    key = (await alice.client.post(f"/api/v1/projects/{project_id}/api-key")).json()["key"]
    return alice, org_id, project_id, key


# ------------------------------------------------------------------ ingest: authentication
@pytest.mark.parametrize(
    "authorization",
    [None, "", "Bearer", "Bearer nope", "Basic abc", "Bearer aegis_xxxxxxxx_" + "a" * 43],
)
async def test_ingest_requires_valid_key(app: FastAPI, authorization: str | None) -> None:
    headers = {"Authorization": authorization} if authorization is not None else {}
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://testserver", headers=headers
    ) as c:
        response = await c.post(INGEST, json=payload([]))
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_api_key"


async def test_revoked_or_replaced_key_stops_working(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, _, project_id, old_key = await setup_project(make_user)
    new_key = (await alice.client.post(f"/api/v1/projects/{project_id}/api-key")).json()["key"]
    async with scanner(old_key) as c:
        assert (await c.post(INGEST, json=payload([]))).status_code == 401
    async with scanner(new_key) as c:
        assert (await c.post(INGEST, json=payload([]))).status_code == 201
    await alice.client.delete(f"/api/v1/projects/{project_id}/api-key")
    async with scanner(new_key) as c:
        assert (await c.post(INGEST, json=payload([]))).status_code == 401


async def test_key_is_write_only(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    """The scanner's key can send findings but cannot read anything (one-way, NFR-08)."""
    _, org_id, project_id, key = await setup_project(make_user)
    async with scanner(key) as c:
        for url in [
            f"/api/v1/projects/{project_id}/findings",
            f"/api/v1/orgs/{org_id}",
            "/api/v1/auth/me",
        ]:
            assert (await c.get(url)).status_code == 401


# ------------------------------------------------------------------ ingest: zero-upload schema
@pytest.mark.parametrize(
    "mutate",
    [
        lambda p: p["findings"][0].update({"message": "db.query('SELECT * FROM users')"}),
        lambda p: p["findings"][0].update({"file": "src/routes/login.ts"}),
        lambda p: p["findings"][0].update({"snippet": "const password = 'hunter2'"}),
        lambda p: p["findings"][0].update({"location": {"file": "a.ts", "snippet": "x"}}),
        lambda p: p.update({"source": "full repository dump"}),
        lambda p: p["findings"][0].update({"vulnerabilityType": "SQL injection in /home/me/app"}),
        lambda p: p["findings"][0].update({"fingerprint": "src/app.ts:42"}),
        lambda p: p["findings"][0].update({"cwe": "CWE-89; DROP TABLE"}),
        lambda p: p["findings"][0].update({"severity": {"$gt": ""}}),
        lambda p: p["scan"].update({"scannerVersion": "1.0 <script>alert(1)</script>"}),
        lambda p: p.update({"schemaVersion": "2.0"}),
        lambda p: p["findings"][0].update({"reportingEngines": ["DAST"]}),  # did not run
        lambda p: p["findings"].append(dict(p["findings"][0])),  # duplicate fingerprint
        lambda p: p["findings"][0].update({"vulnerabilityType": "a" * 129}),
        lambda p: p["findings"][0].update({"message": 'Parameter "q" of GET /search'}),
        lambda p: p["findings"][0].update({"ruleId": "aegiscode.javascript.sql-injection.raw"}),
        lambda p: p["scan"].update({"incompleteEngines": ["DAST"]}),  # did not run
        lambda p: p["scan"].update({"incompleteEngines": ["SAST", "SAST"]}),
        lambda p: p["scan"].update({"warnings": ["src/app.js could not be fully parsed"]}),
        lambda p: p["scan"].update({"finishedAt": "2099-01-01T00:00:00Z"}),
        lambda p: p["scan"].update({"startedAt": "2026-01-01T00:00:00"}),  # no timezone
    ],
)
async def test_ingest_rejects_anything_outside_the_contract(
    make_user: MakeUser,
    scanner: Callable[[str], httpx.AsyncClient],
    mutate: Callable[[dict[str, Any]], None],
) -> None:
    _, _, _project_id, key = await setup_project(make_user)
    body = payload([finding("a")])
    mutate(body)
    async with scanner(key) as c:
        response = await c.post(INGEST, json=body)
    assert response.status_code == 422, response.text
    # The rejected content is never echoed back.
    assert "SELECT" not in response.text
    assert "hunter2" not in response.text


async def test_ingest_size_limits(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    _, _, _, key = await setup_project(make_user)
    async with scanner(key) as c:
        too_many = payload([finding(str(i)) for i in range(10_001)])
        assert (await c.post(INGEST, json=too_many)).status_code in {413, 422}
        huge = b'{"x":"' + b"a" * (6 * 1024 * 1024) + b'"}'
        response = await c.post(INGEST, content=huge, headers={"Content-Type": "application/json"})
        assert response.status_code == 413


async def test_ingest_needs_json_content_type(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    _, _, _, key = await setup_project(make_user)
    async with scanner(key) as c:
        response = await c.post(INGEST, content=b"{}", headers={"Content-Type": "text/plain"})
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "unsupported_media_type"


# ------------------------------------------------------------------ ingest: lifecycle
async def test_findings_lifecycle_new_fixed_reopened(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    base = f"/api/v1/projects/{project_id}"

    async with scanner(key) as c:
        first = await c.post(
            INGEST,
            json=payload(
                [
                    finding("sqli", "critical"),
                    finding("xss", "medium", "xss", cwe="CWE-79"),
                    finding("secret", "high", "hardcoded-secret", cwe=None),
                ]
            ),
        )
        assert first.status_code == 201
        assert first.json() | {"submissionId": None} == {
            "submissionId": None,
            "received": 3,
            "new": 3,
            "fixed": 0,
            "reopened": 0,
        }

        # Second scan: xss fixed in the code, sqli still there.
        second = await c.post(
            INGEST,
            json=payload(
                [
                    finding("sqli", "critical"),
                    finding("secret", "high", "hardcoded-secret", cwe=None),
                ]
            ),
        )
        assert second.json()["fixed"] == 1
        assert second.json()["new"] == 0

        # Third scan: xss is back.
        third = await c.post(
            INGEST,
            json=payload(
                [finding("sqli", "critical"), finding("xss", "medium", "xss", cwe="CWE-79")]
            ),
        )
        assert third.json()["reopened"] == 1

    findings = (await alice.client.get(f"{base}/findings")).json()
    by_type = {f["vulnerabilityType"]: f for f in findings["items"]}
    assert findings["total"] == 3
    assert findings["items"][0]["severity"] == "critical"  # sorted by severity
    assert by_type["sql-injection"]["owaspCategory"] == "A03"
    assert by_type["xss"]["status"] == "open"  # reopened
    assert by_type["hardcoded-secret"]["cwe"] == "CWE-798"  # derived from the type
    assert by_type["hardcoded-secret"]["owaspCategory"] == "A07"
    assert by_type["hardcoded-secret"]["status"] == "fixed"  # missing from scan 3

    detail = (await alice.client.get(f"{base}/findings/{by_type['xss']['id']}")).json()
    assert [h["toStatus"] for h in detail["statusHistory"]] == ["open", "fixed", "open"]
    assert detail["timesSeen"] == 2

    scans = (await alice.client.get(f"{base}/scans")).json()
    assert scans["total"] == 3
    assert scans["items"][0]["reopenedFindings"] == 1  # newest first

    summary = (await alice.client.get(f"{base}/reports/summary")).json()
    assert summary["total"] == 3
    assert summary["severity"] == {"info": 0, "low": 0, "medium": 1, "high": 0, "critical": 1}
    assert summary["status"]["fixed"] == 1
    assert summary["totalScans"] == 3

    project = (await alice.client.get(base)).json()
    assert project["lastScanAt"] is not None


async def test_scan_of_other_engine_does_not_mark_sast_findings_fixed(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    async with scanner(key) as c:
        await c.post(INGEST, json=payload([finding("sqli")], engines=["SAST"]))
        dast = await c.post(INGEST, json=payload([], engines=["DAST"]))
        assert dast.json()["fixed"] == 0
    items = (await alice.client.get(f"/api/v1/projects/{project_id}/findings")).json()["items"]
    assert items[0]["status"] == "open"


async def test_incomplete_engine_does_not_mark_findings_fixed(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    """A SAST run that skipped files ("Semgrep scanned no files") must not close everything."""
    alice, _, project_id, key = await setup_project(make_user)
    base = f"/api/v1/projects/{project_id}"
    async with scanner(key) as c:
        await c.post(INGEST, json=payload([finding("sqli"), finding("xss", vtype="xss")]))
        partial = payload([], engines=["SAST"])
        partial["scan"]["incompleteEngines"] = ["SAST"]
        response = await c.post(INGEST, json=partial)
        assert response.status_code == 201, response.text
        assert response.json()["fixed"] == 0
        # A complete run afterwards does close what it no longer reports.
        complete = await c.post(INGEST, json=payload([finding("sqli")], engines=["SAST"]))
        assert complete.json()["fixed"] == 1
    statuses = {
        i["fingerprint"]: i["status"]
        for i in (await alice.client.get(f"{base}/findings")).json()["items"]
    }
    assert statuses == {fp("sqli"): "open", fp("xss"): "fixed"}
    scans = (await alice.client.get(f"{base}/scans")).json()["items"]
    assert [s["incompleteEngines"] for s in scans] == [[], ["SAST"], []]


async def test_real_scanner_output_is_accepted_and_mapped(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    """Values exactly as @aegiscode/engine-sast and engine-dast produce them."""
    alice, _, project_id, key = await setup_project(make_user)
    long_zap_type = "server-leaks-information-via-x-powered-by-http-response-header-field-s"
    findings = [
        # ZAP passive alert, slug of its name (71 chars), CWE-200
        finding("powered-by", "low", long_zap_type, ["DAST"], "CWE-200"),
        # ZAP "Content Security Policy (CSP) Header Not Set", CWE-693
        finding("csp", "medium", "content-security-policy-csp-header-not-set", ["DAST"], "CWE-693"),
        # Semgrep weak-crypto rule with CWE-1204 (weak IV): outside the Top 10 lists
        finding("iv", "medium", "weak-crypto", ["SAST"], "CWE-1204"),
        # Semgrep rule without metadata
        finding("odd", "medium", "unknown", ["SAST"], None),
    ]
    async with scanner(key) as c:
        response = await c.post(INGEST, json=payload(findings, engines=["SAST", "DAST"]))
    assert response.status_code == 201, response.text
    items = (await alice.client.get(f"/api/v1/projects/{project_id}/findings")).json()["items"]
    by_fp = {i["fingerprint"]: i for i in items}
    assert by_fp[fp("powered-by")]["vulnerabilityType"] == long_zap_type
    assert by_fp[fp("powered-by")]["owaspCategory"] == "A01"
    assert by_fp[fp("csp")]["owaspCategory"] == "A05"
    assert by_fp[fp("iv")]["cwe"] == "CWE-1204"  # the scanner's CWE is kept ...
    assert by_fp[fp("iv")]["owaspCategory"] == "A02"  # ... the category comes from the type
    assert by_fp[fp("odd")]["owaspCategory"] is None  # shown as "unmapped"


# ------------------------------------------------------------------ findings: filters and roles
async def test_filters_and_pagination(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    async with scanner(key) as c:
        await c.post(
            INGEST,
            json=payload(
                [finding(f"h{i}", "high") for i in range(30)]
                + [finding("l", "low", "regex-dos", cwe=None)],
            ),
        )
    base = f"/api/v1/projects/{project_id}/findings"
    page2 = (await alice.client.get(base, params={"page": 2, "pageSize": 10})).json()
    assert page2["total"] == 31
    assert len(page2["items"]) == 10
    assert page2["page"] == 2
    low = (await alice.client.get(base, params={"severity": "low"})).json()
    assert low["total"] == 1
    unmapped = (await alice.client.get(base, params={"owasp": "unmapped"})).json()
    assert unmapped["total"] == 1
    assert unmapped["items"][0]["owaspCategory"] is None

    for bad in [
        {"severity": "extreme"},
        {"pageSize": 1000},
        {"sort": "password_hash"},
        {"owasp": "A11"},
        {"status[$ne]": "x", "status": "nope"},
    ]:
        assert (await alice.client.get(base, params=bad)).status_code == 422, bad


async def test_viewer_reads_but_cannot_change_status(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    bob = await make_user("bob@example.com")
    await add_member(alice, org_id, bob.email, "viewer")
    async with scanner(key) as c:
        await c.post(INGEST, json=payload([finding("sqli")]))
    base = f"/api/v1/projects/{project_id}/findings"
    finding_id = (await bob.client.get(base)).json()["items"][0]["id"]

    forbidden = await bob.client.patch(f"{base}/{finding_id}/status", json={"status": "dismissed"})
    assert forbidden.status_code == 403

    ok = await alice.client.patch(
        f"{base}/{finding_id}/status", json={"status": "dismissed", "note": "<b>test code</b>"}
    )
    assert ok.status_code == 200
    latest = ok.json()["statusHistory"][0]
    assert latest["changedByName"] == "Test User"
    assert latest["note"] == "<b>test code</b>"  # stored as text; React escapes it on render


async def test_findings_are_isolated_between_projects(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    mallory = await make_user("mallory@example.com")
    m_org = await create_org(mallory, "Mallory Org")
    m_project = await create_project(mallory, m_org, "mine")
    async with scanner(key) as c:
        await c.post(INGEST, json=payload([finding("sqli")]))
    alice_finding = (await alice.client.get(f"/api/v1/projects/{project_id}/findings")).json()[
        "items"
    ][0]["id"]

    # Mallory uses her own project in the URL with Alice's finding id: still not found.
    swapped = f"/api/v1/projects/{m_project}/findings/{alice_finding}"
    assert (await mallory.client.get(swapped)).status_code == 404
    assert (
        await mallory.client.patch(f"{swapped}/status", json={"status": "fixed"})
    ).status_code == 404
    assert (await mallory.client.get(f"/api/v1/projects/{project_id}/findings")).status_code == 404
    assert (
        await mallory.client.get(f"/api/v1/projects/{project_id}/reports/summary")
    ).status_code == 404
