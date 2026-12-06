"""Deleting an organization: only its creator, after typing its name; everything in it goes."""

from collections.abc import Awaitable, Callable

import httpx

from app.modules.api_keys.models import ApiKey
from app.modules.audit.models import AuditEvent
from app.modules.findings.models import Finding
from app.modules.invitations.models import Invitation
from app.modules.organizations.models import Membership, Organization
from app.modules.projects.models import Project
from tests.conftest import SignedInUser
from tests.test_ingest_findings import finding, payload
from tests.test_organizations import add_member, create_org, create_project, verify_email

MakeUser = Callable[[str], Awaitable[SignedInUser]]


def delete(user: SignedInUser, org_id: str, confirm: str) -> Awaitable[httpx.Response]:
    return user.client.request("DELETE", f"/api/v1/orgs/{org_id}", json={"confirmName": confirm})


async def test_the_creator_deletes_the_org_with_everything_in_it(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    await verify_email(alice.email)
    org_id = await create_org(alice, "Demo Lab")
    project_id = await create_project(alice, org_id)
    await add_member(alice, org_id, bob.email)
    key = (await alice.client.post(f"/api/v1/projects/{project_id}/api-key")).json()["key"]
    async with scanner(key) as cli:
        assert (await cli.post("/api/v1/ingest", json=payload([finding("a")]))).status_code == 201
    invite = await alice.client.post(
        f"/api/v1/orgs/{org_id}/invitations", json={"email": "dave@example.com", "role": "viewer"}
    )
    assert invite.status_code == 201

    org = (await alice.client.get(f"/api/v1/orgs/{org_id}")).json()
    assert (org["isOwner"], org["canDelete"]) == (True, True)

    wrong = await delete(alice, org_id, "Demo")
    assert wrong.status_code == 422
    assert wrong.json()["error"]["code"] == "confirm_name_mismatch"

    assert (await delete(alice, org_id, "  demo LAB ")).status_code == 204
    for model in (Organization, Membership, Project, Finding, ApiKey, Invitation, AuditEvent):
        assert await model.find_all().count() == 0, model.__name__
    # Gone for everyone, and the scanner key no longer works.
    assert (await bob.client.get(f"/api/v1/orgs/{org_id}")).status_code == 404
    assert (await bob.client.get("/api/v1/orgs")).json() == []
    async with scanner(key) as cli:
        assert (await cli.post("/api/v1/ingest", json=payload([finding("b")]))).status_code == 401
    # The name is free again.
    assert (await bob.client.post("/api/v1/orgs", json={"name": "Demo Lab"})).status_code == 201


async def test_other_admins_and_viewers_cannot_delete(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    carol = await make_user("carol@example.com")
    await verify_email(bob.email)
    org_id = await create_org(alice, "Demo Lab")
    await add_member(alice, org_id, bob.email, role="admin")
    await add_member(alice, org_id, carol.email)

    bob_view = (await bob.client.get(f"/api/v1/orgs/{org_id}")).json()
    assert (bob_view["isOwner"], bob_view["canDelete"]) == (False, False)
    refused = await delete(bob, org_id, "Demo Lab")
    assert refused.status_code == 403
    assert refused.json()["error"]["code"] == "not_org_owner"
    assert (await delete(carol, org_id, "Demo Lab")).status_code == 403
    assert await Organization.find_all().count() == 1


async def test_if_the_creator_left_any_admin_may_delete(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    await verify_email(bob.email)
    org_id = await create_org(alice, "Demo Lab")
    await add_member(alice, org_id, bob.email, role="admin")
    left = await alice.client.delete(f"/api/v1/orgs/{org_id}/members/{alice.id}")
    assert left.status_code == 204, left.text

    assert (await bob.client.get(f"/api/v1/orgs/{org_id}")).json()["canDelete"] is True
    assert (await delete(bob, org_id, "Demo Lab")).status_code == 204
