"""Bulk status change: one status for many findings of a project (plan B6/F5)."""

from collections.abc import Awaitable, Callable

import httpx

from app.modules.audit.models import AuditEvent
from tests.conftest import SignedInUser
from tests.test_ingest_findings import finding, payload, setup_project
from tests.test_organizations import create_project

MakeUser = Callable[[str], Awaitable[SignedInUser]]


async def seed(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient], names: list[str]
) -> tuple[SignedInUser, str, str, list[str]]:
    alice, org_id, project_id, key = await setup_project(make_user)
    async with scanner(key) as cli:
        response = await cli.post("/api/v1/ingest", json=payload([finding(n) for n in names]))
        assert response.status_code == 201, response.text
    items = (await alice.client.get(f"/api/v1/projects/{project_id}/findings")).json()["items"]
    return alice, org_id, project_id, [i["id"] for i in items]


async def test_admin_changes_many_findings_at_once(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, _, project_id, ids = await seed(make_user, scanner, ["a", "b", "c"])
    url = f"/api/v1/projects/{project_id}/findings/status"
    first = await alice.client.patch(
        url, json={"ids": ids[:2], "status": "dismissed", "note": "test fixtures"}
    )
    assert first.status_code == 200, first.text
    assert first.json() == {"updated": 2, "unchanged": 0}

    # Repeats and findings that already have the status are counted, not changed again.
    second = await alice.client.patch(url, json={"ids": [*ids, ids[0]], "status": "dismissed"})
    assert second.json() == {"updated": 1, "unchanged": 2}

    detail = (await alice.client.get(f"/api/v1/projects/{project_id}/findings/{ids[0]}")).json()
    assert detail["status"] == "dismissed"
    assert "test fixtures" in [h["note"] for h in detail["statusHistory"]]
    assert await AuditEvent.find({"action": "finding.status_changed"}).count() == 3


async def test_bulk_change_is_all_or_nothing_across_projects(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, org_id, project_id, ids = await seed(make_user, scanner, ["a"])
    other_project = await create_project(alice, org_id, "other")
    # A finding id of project A sent to project B is unknown there: 404, and nothing changes.
    response = await alice.client.patch(
        f"/api/v1/projects/{other_project}/findings/status",
        json={"ids": ids, "status": "fixed"},
    )
    assert response.status_code == 404
    detail = (await alice.client.get(f"/api/v1/projects/{project_id}/findings/{ids[0]}")).json()
    assert detail["status"] == "open"


async def test_bulk_change_limits(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice, _, project_id, ids = await seed(make_user, scanner, ["a"])
    url = f"/api/v1/projects/{project_id}/findings/status"
    too_many = [ids[0]] * 101
    for body in (
        {"ids": [], "status": "fixed"},
        {"ids": too_many, "status": "fixed"},
        {"ids": ["not-an-id"], "status": "fixed"},
        {"ids": ids, "status": "deleted"},
        {"ids": ids, "status": "fixed", "extra": 1},
    ):
        assert (await alice.client.patch(url, json=body)).status_code == 422, body
