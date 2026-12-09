"""Project delete with all its data (B4), the audit log (B6) and request logging (B9)."""

import json
import logging
from collections.abc import Awaitable, Callable
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from app.core.logging import JsonFormatter
from app.modules.api_keys.models import ApiKey
from app.modules.audit.models import AuditEvent
from app.modules.findings.models import Finding, ScanSubmission
from app.modules.projects.models import Project
from app.modules.reports.models import PostureSnapshot, Report
from tests.conftest import SignedInUser
from tests.test_export import export
from tests.test_ingest_findings import INGEST, finding, payload, setup_project
from tests.test_invitations import invite, verified_admin_with_org
from tests.test_organizations import add_member, create_org, create_project, verify_email

MakeUser = Callable[[str], Awaitable[SignedInUser]]
Scanner = Callable[[str], httpx.AsyncClient]


async def ingest(scanner: Scanner, key: str, body: dict[str, Any]) -> httpx.Response:
    async with scanner(key) as c:
        return await c.post(INGEST, json=body)


async def delete_project(
    user: SignedInUser, project_id: str, name: str | None = "vulnerable-shop", **kwargs: Any
) -> httpx.Response:
    body = {"confirmName": name} if name is not None else None
    return await user.client.request(
        "DELETE", f"/api/v1/projects/{project_id}", json=body, **kwargs
    )


async def project_data_counts(project_id: str) -> dict[str, int]:
    from beanie import PydanticObjectId

    pid = PydanticObjectId(project_id)
    return {
        "project": await Project.find({"_id": pid}).count(),
        "keys": await ApiKey.find({"project_id": pid}).count(),
        "findings": await Finding.find({"project_id": pid}).count(),
        "scans": await ScanSubmission.find({"project_id": pid}).count(),
        "snapshots": await PostureSnapshot.find({"project_id": pid}).count(),
        "reports": await Report.find({"project_id": pid}).count(),
    }


async def audit_entries(user: SignedInUser, org_id: str, **params: Any) -> list[dict[str, Any]]:
    response = await user.client.get(f"/api/v1/orgs/{org_id}/audit-log", params=params)
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


# ------------------------------------------------------------------ project delete
async def test_delete_removes_the_project_and_all_its_data(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    assert (await ingest(scanner, key, payload([finding("a"), finding("b")]))).status_code == 201
    assert (await export(alice, project_id, format="json")).status_code == 200
    other = await create_project(alice, org_id, name="other")
    other_key = (await alice.client.post(f"/api/v1/projects/{other}/api-key")).json()["key"]
    assert (await ingest(scanner, other_key, payload([finding("z")]))).status_code == 201

    before = await project_data_counts(project_id)
    assert all(before.values()), before  # every kind of data exists before

    response = await delete_project(alice, project_id, name="  Vulnerable-Shop ")
    assert response.status_code == 204, response.text
    assert await project_data_counts(project_id) == dict.fromkeys(before, 0)

    # The other project of the organization is untouched.
    assert (await project_data_counts(other))["findings"] == 1
    # The old key stops working, the project is gone, the organization and its members stay.
    assert (await ingest(scanner, key, payload([finding("c")]))).status_code == 401
    assert (await alice.client.get(f"/api/v1/projects/{project_id}")).status_code == 404
    projects = (await alice.client.get(f"/api/v1/orgs/{org_id}/projects")).json()
    assert [p["name"] for p in projects] == ["other"]
    # The name can be used again.
    await create_project(alice, org_id)


async def test_delete_needs_the_exact_name(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("a")]))
    for name in ["vulnerable-sho", "other", ""]:
        response = await delete_project(alice, project_id, name=name)
        assert response.status_code == 422, name
    assert (await delete_project(alice, project_id, name=None)).status_code == 422
    extra = await alice.client.request(
        "DELETE",
        f"/api/v1/projects/{project_id}",
        json={"confirmName": "vulnerable-shop", "cascade": False},
    )
    assert extra.status_code == 422
    operator = await alice.client.request(
        "DELETE", f"/api/v1/projects/{project_id}", json={"confirmName": {"$ne": ""}}
    )
    assert operator.status_code == 422
    assert (await project_data_counts(project_id))["findings"] == 1


async def test_only_admins_delete_and_csrf_is_required(make_user: MakeUser) -> None:
    alice, org_id, project_id, _ = await setup_project(make_user)
    viewer = await make_user("viewer@example.com")
    await add_member(alice, org_id, viewer.email, "viewer")
    assert (await delete_project(viewer, project_id)).status_code == 403

    stranger = await make_user("stranger@example.com")
    await create_org(stranger)
    assert (await delete_project(stranger, project_id)).status_code == 404

    no_csrf = await delete_project(alice, project_id, extensions={"no_csrf": True})
    assert no_csrf.status_code == 403
    assert (await project_data_counts(project_id))["project"] == 1


# ------------------------------------------------------------------ audit log
async def test_admin_actions_are_recorded(make_user: MakeUser, scanner: Scanner) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    bob = await make_user("bob@example.com")
    await verify_email(bob.email)
    await add_member(alice, org_id, bob.email, "viewer")
    member_url = f"/api/v1/orgs/{org_id}/members/{bob.id}"
    assert (await alice.client.patch(member_url, json={"role": "admin"})).status_code == 200
    await alice.client.patch(f"/api/v1/orgs/{org_id}", json={"name": "Renamed Org"})
    await alice.client.patch(f"/api/v1/projects/{project_id}", json={"description": "Shop"})

    await ingest(scanner, key, payload([finding("a")]))
    finding_id = (await alice.client.get(f"/api/v1/projects/{project_id}/findings")).json()[
        "items"
    ][0]["id"]
    status_url = f"/api/v1/projects/{project_id}/findings/{finding_id}/status"
    await alice.client.patch(status_url, json={"status": "dismissed", "note": "test fixture"})
    await alice.client.delete(f"/api/v1/projects/{project_id}/api-key")
    assert (await alice.client.delete(member_url)).status_code == 204

    entries = await audit_entries(alice, org_id)
    actions = [e["action"] for e in entries]
    assert actions == [
        "member.removed",
        "api_key.revoked",
        "finding.status_changed",
        "project.updated",
        "org.renamed",
        "member.role_changed",
        "member.added",
        "api_key.created",
        "project.created",
    ]
    by_action = {e["action"]: e for e in entries}
    assert by_action["member.role_changed"]["details"] == {
        "member": "Test User",
        "member_email": "bob@example.com",
        "old_role": "viewer",
        "new_role": "admin",
    }
    status_change = by_action["finding.status_changed"]
    assert status_change["details"]["old_status"] == "open"
    assert status_change["details"]["new_status"] == "dismissed"
    assert status_change["details"]["note"] == "test fixture"
    assert status_change["projectName"] == "vulnerable-shop"
    assert status_change["actor"]["id"] == alice.id
    assert by_action["org.renamed"]["details"] == {
        "old_name": "FAST FYP",
        "new_name": "Renamed Org",
    }

    # The API key itself is never written to the audit log, only its public prefix.
    stored = json.dumps([e.model_dump(mode="json") for e in await AuditEvent.find().to_list()])
    assert key not in stored
    assert key.split("_", 2)[2] not in stored  # nor its secret part (which may contain "_")
    assert by_action["api_key.created"]["details"]["prefix"].endswith("_…")


async def test_project_deletion_is_recorded_and_older_entries_stay(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("a"), finding("b")]))
    assert (await delete_project(alice, project_id)).status_code == 204
    entries = await audit_entries(alice, org_id, project=project_id)
    assert [e["action"] for e in entries] == [
        "project.deleted",
        "api_key.created",
        "project.created",
    ]
    deleted = entries[0]
    assert deleted["projectName"] is None  # the project is gone ...
    assert deleted["details"] == {"project": "vulnerable-shop", "findings": 2, "scans": 1}


async def test_invitations_are_recorded(make_user: MakeUser) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    created = await invite(admin, org_id, "guest@example.com")
    await admin.client.delete(f"/api/v1/orgs/{org_id}/invitations/{created['id']}")
    entries = await audit_entries(
        admin, org_id, action=["invitation.created", "invitation.revoked"]
    )
    assert [(e["action"], e["details"]["email"]) for e in entries] == [
        ("invitation.revoked", "guest@example.com"),
        ("invitation.created", "guest@example.com"),
    ]


async def test_audit_log_is_for_admins_of_that_organization(make_user: MakeUser) -> None:
    alice, org_id, _, _ = await setup_project(make_user)
    viewer = await make_user("viewer@example.com")
    await add_member(alice, org_id, viewer.email, "viewer")
    url = f"/api/v1/orgs/{org_id}/audit-log"
    assert (await viewer.client.get(url)).status_code == 403

    stranger = await make_user("stranger@example.com")
    stranger_org = await create_org(stranger)
    assert (await stranger.client.get(url)).status_code == 404
    # Each organization sees only its own entries.
    own = await audit_entries(stranger, stranger_org)
    assert own == []


@pytest.mark.parametrize(
    "params",
    [{"action": "user.deleted"}, {"project": "nope"}, {"pageSize": 101}, {"page": 0}],
)
async def test_audit_log_parameters_are_validated(make_user: MakeUser, params: Any) -> None:
    alice, org_id, _, _ = await setup_project(make_user)
    response = await alice.client.get(f"/api/v1/orgs/{org_id}/audit-log", params=params)
    assert response.status_code == 422


async def test_audit_log_pages(make_user: MakeUser) -> None:
    alice, org_id, _, _ = await setup_project(make_user)
    for i in range(4):
        await create_project(alice, org_id, name=f"p{i}")
    url = f"/api/v1/orgs/{org_id}/audit-log"
    first = (await alice.client.get(url, params={"pageSize": 3})).json()
    second = (await alice.client.get(url, params={"pageSize": 3, "page": 2})).json()
    assert first["total"] == 6  # 5 projects created + 1 key
    assert len(first["items"]) == 3
    assert len(second["items"]) == 3
    assert {e["id"] for e in first["items"]}.isdisjoint(e["id"] for e in second["items"])


async def test_a_failing_audit_write_does_not_undo_the_change(
    make_user: MakeUser, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    alice, org_id, _, _ = await setup_project(make_user)

    async def broken(self: AuditEvent, *args: Any, **kwargs: Any) -> None:
        raise RuntimeError("database unavailable")

    monkeypatch.setattr(AuditEvent, "insert", broken)
    with caplog.at_level(logging.ERROR, logger="aegiscode.audit"):
        await create_project(alice, org_id, name="still-created")
    assert "could not write audit entry project.created" in caplog.text


# ------------------------------------------------------------------ request logging
async def test_every_response_has_a_request_id(app: FastAPI, make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    response = await alice.client.get("/api/v1/auth/me")
    generated = response.headers["X-Request-ID"]
    assert len(generated) == 32

    kept = await alice.client.get("/api/v1/auth/me", headers={"X-Request-ID": "trace-1234abcd"})
    assert kept.headers["X-Request-ID"] == "trace-1234abcd"

    for bad in ["short", "x" * 65, "with space here", "<script>alert(1)</script>"]:
        replaced = await alice.client.get("/api/v1/auth/me", headers={"X-Request-ID": bad})
        assert replaced.headers["X-Request-ID"] != bad


async def test_access_lines_are_json_without_ids_or_secrets(
    make_user: MakeUser, scanner: Scanner, caplog: pytest.LogCaptureFixture
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    with caplog.at_level(logging.INFO, logger="aegiscode.access"):
        await alice.client.get(
            f"/api/v1/projects/{project_id}/findings",
            params={"q": "secret-search-text"},
            headers={"X-Request-ID": "req-abcdef12"},
        )
        await ingest(scanner, key, payload([finding("a")]))
    lines = [
        json.loads(JsonFormatter().format(r))
        for r in caplog.records
        if r.name == "aegiscode.access"
    ]
    findings_line = next(line for line in lines if line["route"].endswith("/findings"))
    assert findings_line["route"] == "/api/v1/projects/{project_id}/findings"
    assert findings_line["request_id"] == "req-abcdef12"
    assert findings_line["user_id"] == alice.id
    assert findings_line["project_id"] == project_id
    assert findings_line["status"] == 200
    assert isinstance(findings_line["duration_ms"], float)

    ingest_line = next(line for line in lines if line["route"] == "/api/v1/ingest")
    assert ingest_line["project_id"] == project_id
    assert ingest_line["status"] == 201

    text = json.dumps(lines)
    assert "secret-search-text" not in text  # no query strings
    assert key not in text  # no API keys
    # The secret may itself contain "_": take everything after the second "_".
    secret = key.split("_", 2)[2]
    assert len(secret) == 43
    assert secret not in text
    assert alice.client.cookies.get("aegis_csrf") not in text  # no cookies


async def test_unexpected_errors_show_a_reference(
    app: FastAPI,
    make_user: MakeUser,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    from app.modules.projects import service as project_service

    alice = await make_user("alice@example.com")
    org_id = await create_org(alice)
    # Like a real server: the 500 response is sent instead of the error reaching the client.
    client = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
        base_url=str(alice.client.base_url),
        cookies=alice.client.cookies,
        headers={"Origin": alice.client.headers["Origin"]},
    )

    async def boom(*args: Any, **kwargs: Any) -> None:
        raise RuntimeError("internal detail that must not leak")

    monkeypatch.setattr(project_service.ProjectService, "list_for_org", boom)
    with caplog.at_level(logging.ERROR, logger="aegiscode.errors"):
        async with client:
            response = await client.get(
                f"/api/v1/orgs/{org_id}/projects", headers={"X-Request-ID": "req-99999999"}
            )
    assert response.status_code == 500
    error = response.json()["error"]
    assert error["code"] == "internal_error"
    assert error["details"] == {"requestId": "req-99999999"}
    assert "req-99999999" in error["message"]
    assert "internal detail" not in response.text
    assert response.headers["X-Request-ID"] == "req-99999999"
    # The log has the full error, tied to the same request id.
    record = next(r for r in caplog.records if r.name == "aegiscode.errors")
    logged = json.loads(JsonFormatter().format(record))
    assert logged["request_id"] == "req-99999999"
    assert "RuntimeError: internal detail" in logged["exc"]
