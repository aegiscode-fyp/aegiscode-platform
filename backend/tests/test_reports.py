"""Reports (plan B7): summary, trends and compliance, checked against hand-counted values."""

import json
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from beanie import PydanticObjectId

from app.modules.compliance.cwe_names import CWE_NAMES
from app.modules.compliance.owasp import owasp_categories, parse_owasp_ref
from app.modules.reports import snapshots
from app.modules.reports.models import PostureSnapshot
from tests.conftest import SignedInUser
from tests.test_ingest_findings import INGEST, finding, fp, payload, setup_project
from tests.test_organizations import add_member

MakeUser = Callable[[str], Awaitable[SignedInUser]]
Scanner = Callable[[str], httpx.AsyncClient]
ZERO = {"info": 0, "low": 0, "medium": 0, "high": 0, "critical": 0}

FIRST_SCAN = [
    finding("sqli", "critical", "sql-injection", ["SAST", "DAST"], "CWE-89"),
    finding("sqli2", "high", "sql-injection", ["SAST"], "CWE-89"),
    finding("xss", "high", "xss", ["SAST"], "CWE-79"),
    finding("csp", "medium", "csp", ["DAST"], "CWE-693"),
    finding("secret", "critical", "hardcoded-secret", ["SAST"], "CWE-798"),
    finding("ssrf", "medium", "ssrf", ["SAST"], "CWE-918"),
    finding("odd", "low", "unknown", ["SAST"], None),
    finding("odd2", "low", "unknown", ["SAST"], None),
]


async def seeded(make_user: MakeUser, scanner: Scanner) -> tuple[SignedInUser, str, str]:
    """Scan 1 reports 8 findings; scan 2 no longer reports the XSS (fixed); an admin dismisses
    "odd". Active afterwards: sqli, sqli2, csp, secret, ssrf, odd2."""
    alice, org_id, project_id, key = await setup_project(make_user)
    async with scanner(key) as c:
        first = await c.post(INGEST, json=payload(FIRST_SCAN, engines=["SAST", "DAST"]))
        assert first.status_code == 201, first.text
        second_findings = [f for f in FIRST_SCAN if f["fingerprint"] != fp("xss")]
        second = await c.post(INGEST, json=payload(second_findings, engines=["SAST", "DAST"]))
        assert second.json()["fixed"] == 1
    base = f"/api/v1/projects/{project_id}"
    items = (await alice.client.get(f"{base}/findings", params={"pageSize": 100})).json()["items"]
    odd = next(i for i in items if i["fingerprint"] == fp("odd"))
    dismissed = await alice.client.patch(
        f"{base}/findings/{odd['id']}/status", json={"status": "dismissed"}
    )
    assert dismissed.status_code == 200, dismissed.text
    return alice, org_id, project_id


async def get(user: SignedInUser, project_id: str, path: str, **params: str) -> dict[str, Any]:
    response = await user.client.get(f"/api/v1/projects/{project_id}/reports/{path}", params=params)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


# ------------------------------------------------------------------ summary
async def test_summary_of_an_empty_project(make_user: MakeUser) -> None:
    alice, _, project_id, _ = await setup_project(make_user)
    summary = await get(alice, project_id, "summary")
    assert summary["hasData"] is False  # UC-07 A2
    assert summary["severity"] == ZERO
    assert summary["engines"] == {"SAST": 0, "DAST": 0, "IAST": 0}
    assert summary["topTypes"] == []
    assert summary["lastScan"] is None


async def test_summary_matches_hand_counted_values(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    summary = await get(alice, project_id, "summary")
    assert summary["hasData"] is True
    assert summary["total"] == 8
    assert summary["severity"] == {"info": 0, "low": 1, "medium": 2, "high": 1, "critical": 2}
    assert summary["engines"] == {"SAST": 5, "DAST": 2, "IAST": 0}
    assert summary["status"] == {"open": 6, "confirmed": 0, "dismissed": 1, "fixed": 1}
    assert summary["topTypes"] == [
        {"vulnerabilityType": "sql-injection", "count": 2},
        {"vulnerabilityType": "csp", "count": 1},
        {"vulnerabilityType": "hardcoded-secret", "count": 1},
        {"vulnerabilityType": "ssrf", "count": 1},
        {"vulnerabilityType": "unknown", "count": 1},
    ]
    assert summary["fixedLast30Days"] == 1
    assert summary["totalScans"] == 2
    assert summary["lastScan"]["fixedFindings"] == 1


# ------------------------------------------------------------------ trends
async def test_daily_trend_ends_at_the_live_state(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    trend = await get(alice, project_id, "trends")
    assert (trend["range"], trend["bucket"]) == ("30d", "day")
    points = trend["points"]
    assert len(points) == 30
    today = datetime.now(UTC).date().isoformat()
    assert points[-1]["date"].startswith(today)
    assert points[-1]["open"] == {"info": 0, "low": 1, "medium": 2, "high": 1, "critical": 2}
    assert (points[-1]["new"], points[-1]["fixed"], points[-1]["reopened"]) == (8, 1, 0)
    assert all(p["open"] == ZERO and p["new"] == 0 for p in points[:-1])
    assert len((await get(alice, project_id, "trends", range="90d"))["points"]) == 90
    assert len((await get(alice, project_id, "trends", range="all"))["points"]) == 1

    causes = [s.cause for s in await PostureSnapshot.find_all().sort("at").to_list()]
    assert causes == ["scan", "scan", "status"]  # the dismissal is recorded too


async def test_trend_per_submission(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    points = (await get(alice, project_id, "trends", bucket="submission"))["points"]
    assert [(p["new"], p["fixed"]) for p in points] == [(8, 0), (0, 1)]
    assert points[0]["open"] == {"info": 0, "low": 2, "medium": 2, "high": 2, "critical": 2}
    assert points[1]["open"] == {"info": 0, "low": 2, "medium": 2, "high": 1, "critical": 2}


async def test_daily_trend_carries_values_forward(make_user: MakeUser) -> None:
    alice, org_id, project_id, _ = await setup_project(make_user)
    today = datetime.now(UTC).replace(hour=12, minute=0, second=0, microsecond=0)

    def snap(days_ago: int, critical: int, minute: int = 0, **counts: int) -> PostureSnapshot:
        return PostureSnapshot(
            project_id=PydanticObjectId(project_id),
            org_id=PydanticObjectId(org_id),
            at=today - timedelta(days=days_ago) + timedelta(minutes=minute),
            cause="scan",
            open_by_severity={**ZERO, "critical": critical},
            **counts,
        )

    await PostureSnapshot.insert_many(
        [
            snap(40, 5),  # before the 30-day window: the starting value
            snap(10, 3, new=2, fixed=4),
            snap(5, 9, new=1),
            snap(5, 7, minute=30, fixed=2),  # the day ends at its last snapshot
        ]
    )
    points = (await get(alice, project_id, "trends"))["points"]
    critical = [p["open"]["critical"] for p in points]
    assert critical[0] == 5  # today-29
    assert critical[19] == 3  # today-10
    assert (points[19]["new"], points[19]["fixed"]) == (2, 4)
    assert critical[24] == 7  # today-5
    assert (points[24]["new"], points[24]["fixed"]) == (1, 2)
    assert critical[28] == 7  # carried forward
    assert critical[29] == 0  # today: the live state (this project has no findings)
    assert len((await get(alice, project_id, "trends", range="all"))["points"]) == 41


# ------------------------------------------------------------------ compliance
async def test_compliance_2025_and_2021(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    c25 = await get(alice, project_id, "compliance")  # 2025 is the default (plan F7)
    assert (c25["standard"], c25["edition"]) == ("owasp2025", "2025")
    assert [c["id"] for c in c25["categories"]] == [f"A{n:02d}:2025" for n in range(1, 11)]
    tiles = {c["code"]: (c["count"], c["highestSeverity"]) for c in c25["categories"]}
    assert tiles == {
        "A01": (1, "medium"),  # SSRF moved into Broken Access Control
        "A02": (0, None),
        "A03": (0, None),
        "A04": (0, None),
        "A05": (2, "critical"),  # injection
        "A06": (1, "medium"),  # CWE-693
        "A07": (1, "critical"),  # hard-coded credentials
        "A08": (0, None),
        "A09": (0, None),
        "A10": (0, None),
    }
    assert c25["categories"][4]["name"] == "Injection"
    assert c25["unmapped"] == 1  # odd2 (A3); the dismissed "odd" is not counted
    assert c25["withoutCwe"] == 1
    assert c25["total"] == 6
    assert sum(c["count"] for c in c25["categories"]) + c25["unmapped"] == c25["total"]
    assert [(r["id"], r["count"], r["category"]) for r in c25["cwes"]] == [
        ("CWE-89", 2, "A05"),
        ("CWE-798", 1, "A07"),
        ("CWE-693", 1, "A06"),
        ("CWE-918", 1, "A01"),
    ]
    assert c25["cwes"][0]["name"].endswith("('SQL Injection')")

    c21 = await get(alice, project_id, "compliance", standard="owasp2021")
    tiles21 = {c["code"]: c["count"] for c in c21["categories"] if c["count"]}
    assert tiles21 == {"A03": 2, "A05": 1, "A07": 1, "A10": 1}
    assert c21["total"] == c25["total"]  # every finding counted once in each edition
    assert sum(c["count"] for c in c21["categories"]) + c21["unmapped"] == c21["total"]


async def test_compliance_of_an_empty_project_lists_all_ten(make_user: MakeUser) -> None:
    alice, _, project_id, _ = await setup_project(make_user)
    body = await get(alice, project_id, "compliance", standard="owasp2021")
    assert len(body["categories"]) == 10
    assert all(c["count"] == 0 and c["highestSeverity"] is None for c in body["categories"])
    assert (body["total"], body["unmapped"], body["cwes"]) == (0, 0, [])


# ------------------------------------------------------------------ access and input
async def test_viewer_reads_reports_and_strangers_get_404(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, project_id = await seeded(make_user, scanner)
    bob = await make_user("bob@example.com")
    await add_member(alice, org_id, "bob@example.com", "viewer")
    mallory = await make_user("mallory@example.com")
    for path in ["summary", "trends", "compliance"]:
        assert (
            await bob.client.get(f"/api/v1/projects/{project_id}/reports/{path}")
        ).status_code == 200
        stranger = await mallory.client.get(f"/api/v1/projects/{project_id}/reports/{path}")
        assert stranger.status_code == 404


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("trends", {"range": "7d"}),
        ("trends", {"bucket": "week"}),
        ("trends", {"range": {"$gt": ""}}),
        ("compliance", {"standard": "owasp2017"}),
        ("compliance", {"standard": "owasp_category"}),
    ],
)
async def test_report_parameters_are_validated(
    make_user: MakeUser, path: str, params: dict[str, Any]
) -> None:
    alice, _, project_id, _ = await setup_project(make_user)
    response = await alice.client.get(
        f"/api/v1/projects/{project_id}/reports/{path}", params=params
    )
    assert response.status_code == 422


async def test_a_failing_snapshot_never_fails_the_scan(
    make_user: MakeUser, scanner: Scanner, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(_: PydanticObjectId) -> dict[str, int]:
        raise RuntimeError("database hiccup")

    monkeypatch.setattr(snapshots, "open_by_severity", broken)
    _, _, _, key = await setup_project(make_user)
    async with scanner(key) as c:
        response = await c.post(INGEST, json=payload([finding("a")]))
    assert response.status_code == 201
    assert await PostureSnapshot.count() == 0


# ------------------------------------------------------------------ mapping vs scanner rules
FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "scanner_rule_metadata.json").read_text()
)
# Rules whose declared category differs from the official CWE lists. Reported to the scanner
# team (docs/ingest-contract.md): CWE-347 is Cryptographic Failures in both editions.
KNOWN_DISAGREEMENTS = {
    "aegiscode.javascript.insecure-auth-config.jwt-insecure-options",
    "aegiscode.javascript.insecure-auth-config.jwt-decode-without-verify",
}


def test_mapping_table_agrees_with_scanner_rule_metadata() -> None:
    """Plan B7 step 4: the dashboard and the scanner must not disagree about OWASP categories."""
    disagreeing = set()
    for rule in FIXTURE["rules"]:
        declared = dict(
            reversed(parsed) for ref in rule["owasp"] if (parsed := parse_owasp_ref(ref))
        )
        assert set(declared) == {"2021", "2025"}, rule["id"]  # every rule declares both
        mapped = owasp_categories(rule["cwe"], "unknown", rule["owasp"])
        if mapped != declared:
            disagreeing.add(rule["id"])
    assert disagreeing == KNOWN_DISAGREEMENTS  # a fixed rule must be removed from the list


def test_every_scanner_cwe_has_a_name() -> None:
    cwes = {int(r["cwe"][4:]) for r in FIXTURE["rules"] if r["cwe"]}
    assert cwes <= set(CWE_NAMES)
