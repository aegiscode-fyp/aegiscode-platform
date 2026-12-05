"""Project list: open findings per severity for each project (dashboard project table)."""

from tests.test_ingest_findings import finding, payload, setup_project
from tests.test_organizations import create_org, create_project
from tests.test_scan_compare_filters import MakeUser, Scanner, ingest

ZERO = {"info": 0, "low": 0, "medium": 0, "high": 0, "critical": 0}


async def test_list_counts_open_and_confirmed_findings_by_severity(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    empty_id = await create_project(alice, org_id, "no-scans-yet")
    await ingest(
        scanner,
        key,
        payload(
            [
                finding("a", "critical"),
                finding("b", "critical"),
                finding("c", "high"),
                finding("d", "low"),
                finding("e", "medium"),
            ]
        ),
    )
    items = (await alice.client.get(f"/api/v1/projects/{project_id}/findings")).json()["items"]
    by_sev = {i["severity"]: i["id"] for i in items}
    # Confirmed still counts as open; dismissed does not.
    for fid, status in ((by_sev["critical"], "confirmed"), (by_sev["medium"], "dismissed")):
        r = await alice.client.patch(
            f"/api/v1/projects/{project_id}/findings/{fid}/status", json={"status": status}
        )
        assert r.status_code == 200, r.text
    # A later full scan without "d" marks it fixed, so it no longer counts.
    await ingest(
        scanner,
        key,
        payload(
            [
                finding("a", "critical"),
                finding("b", "critical"),
                finding("c", "high"),
                finding("e", "medium"),
            ]
        ),
    )

    response = await alice.client.get(f"/api/v1/orgs/{org_id}/projects")
    assert response.status_code == 200, response.text
    rows = {p["id"]: p for p in response.json()}
    assert rows[project_id]["openBySeverity"] == {**ZERO, "critical": 2, "high": 1}
    assert rows[empty_id]["openBySeverity"] == ZERO

    # The single-project endpoint does not compute counts.
    single = (await alice.client.get(f"/api/v1/projects/{project_id}")).json()
    assert single.get("openBySeverity") is None


async def test_counts_never_mix_organizations(make_user: MakeUser, scanner: Scanner) -> None:
    _, _, _, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("x", "critical")]))
    bob = await make_user("bob@example.com")
    bob_org = await create_org(bob, "Bob Co")
    await create_project(bob, bob_org, "bob-app")
    rows = (await bob.client.get(f"/api/v1/orgs/{bob_org}/projects")).json()
    assert [r["openBySeverity"] for r in rows] == [ZERO]
