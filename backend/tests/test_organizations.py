"""Organizations, members, projects and API keys: roles and tenant isolation."""

from collections.abc import Awaitable, Callable

import pytest

from app.modules.users.models import User
from tests.conftest import SignedInUser

MakeUser = Callable[[str], Awaitable[SignedInUser]]


async def create_org(user: SignedInUser, name: str | None = None) -> str:
    response = await user.client.post("/api/v1/orgs", json={"name": name or "FAST FYP"})
    if name is None and response.status_code == 409:  # names are unique: the default was taken
        unique = f"FAST FYP {user.email.split('@')[0]}"
        response = await user.client.post("/api/v1/orgs", json={"name": unique})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def create_project(user: SignedInUser, org_id: str, name: str = "vulnerable-shop") -> str:
    response = await user.client.post(f"/api/v1/orgs/{org_id}/projects", json={"name": name})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def add_member(admin: SignedInUser, org_id: str, email: str, role: str = "viewer") -> None:
    response = await admin.client.post(
        f"/api/v1/orgs/{org_id}/members", json={"email": email, "role": role}
    )
    assert response.status_code == 201, response.text


async def verify_email(email: str) -> None:
    """Simulate a proven email address (today: signing in with Google once)."""
    user = await User.find_one(User.email == email)
    assert user is not None
    user.email_verified = True
    await user.save()


async def unverify(email: str) -> None:
    """An address never proven, like password sign-ups made before sign-up codes existed."""
    user = await User.find_one(User.email == email)
    assert user is not None
    user.email_verified = False
    await user.save()


# ------------------------------------------------------------------ organizations
async def test_creator_becomes_admin(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    org_id = await create_org(alice)
    orgs = (await alice.client.get("/api/v1/orgs")).json()
    assert [(o["id"], o["myRole"], o["memberCount"]) for o in orgs] == [(org_id, "admin", 1)]


async def test_org_requires_sign_in(client_factory: Callable[[], object]) -> None:
    async with client_factory() as anonymous:  # type: ignore[attr-defined]
        assert (await anonymous.get("/api/v1/orgs")).status_code == 401


async def test_non_member_gets_404_everywhere(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    mallory = await make_user("mallory@example.com")
    org_id = await create_org(alice)
    project_id = await create_project(alice, org_id)

    for method, url in [
        ("GET", f"/api/v1/orgs/{org_id}"),
        ("GET", f"/api/v1/orgs/{org_id}/members"),
        ("GET", f"/api/v1/orgs/{org_id}/projects"),
        ("GET", f"/api/v1/projects/{project_id}"),
        ("GET", f"/api/v1/projects/{project_id}/api-key"),
        ("POST", f"/api/v1/projects/{project_id}/api-key"),
        ("DELETE", f"/api/v1/projects/{project_id}/api-key"),
        ("PATCH", f"/api/v1/projects/{project_id}"),
    ]:
        kwargs = {"json": {"name": "x"}} if method == "PATCH" else {}
        response = await mallory.client.request(method, url, **kwargs)
        assert response.status_code == 404, (method, url, response.status_code)

    # And mallory cannot add herself to alice's organization.
    response = await mallory.client.post(
        f"/api/v1/orgs/{org_id}/members", json={"email": "mallory@example.com", "role": "admin"}
    )
    assert response.status_code == 404
    assert (await mallory.client.get("/api/v1/orgs")).json() == []


async def test_invalid_object_ids_are_rejected(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    for bad in ["not-an-id", "%24ne", "000000000000000000000000"]:
        response = await alice.client.get(f"/api/v1/orgs/{bad}")
        assert response.status_code in {404, 422}


# ------------------------------------------------------------------ members and roles
async def test_admin_adds_viewer_by_email(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    org_id = await create_org(alice)
    await add_member(alice, org_id, "BOB@example.com", "viewer")

    members = (await bob.client.get(f"/api/v1/orgs/{org_id}/members")).json()
    assert {(m["user"]["email"], m["role"]) for m in members} == {
        ("alice@example.com", "admin"),
        ("bob@example.com", "viewer"),
    }
    assert "passwordHash" not in str(members)


async def test_adding_unknown_email_or_duplicate(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    org_id = await create_org(alice)
    unknown = await alice.client.post(
        f"/api/v1/orgs/{org_id}/members", json={"email": "nobody@example.com"}
    )
    assert unknown.status_code == 404
    assert unknown.json()["error"]["code"] == "user_not_found"
    duplicate = await alice.client.post(
        f"/api/v1/orgs/{org_id}/members", json={"email": "alice@example.com"}
    )
    assert duplicate.status_code == 409


async def test_viewer_is_read_only(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    org_id = await create_org(alice)
    project_id = await create_project(alice, org_id)
    await add_member(alice, org_id, bob.email, "viewer")

    # Can read
    assert (await bob.client.get(f"/api/v1/orgs/{org_id}")).status_code == 200
    assert (await bob.client.get(f"/api/v1/projects/{project_id}")).status_code == 200
    assert (await bob.client.get(f"/api/v1/projects/{project_id}/api-key")).status_code == 200

    # Cannot change anything
    for method, url, body in [
        ("PATCH", f"/api/v1/orgs/{org_id}", {"name": "pwned"}),
        ("POST", f"/api/v1/orgs/{org_id}/members", {"email": "x@example.com"}),
        ("PATCH", f"/api/v1/orgs/{org_id}/members/{alice.id}", {"role": "viewer"}),
        ("DELETE", f"/api/v1/orgs/{org_id}/members/{alice.id}", None),
        ("POST", f"/api/v1/orgs/{org_id}/projects", {"name": "new"}),
        ("PATCH", f"/api/v1/projects/{project_id}", {"name": "renamed"}),
        ("POST", f"/api/v1/projects/{project_id}/api-key", None),
        ("DELETE", f"/api/v1/projects/{project_id}/api-key", None),
    ]:
        response = await bob.client.request(method, url, json=body)
        assert response.status_code == 403, (method, url, response.status_code)

    # Viewer cannot promote themselves.
    response = await bob.client.patch(
        f"/api/v1/orgs/{org_id}/members/{bob.id}", json={"role": "admin"}
    )
    assert response.status_code == 403


async def test_last_admin_cannot_be_removed_or_demoted(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    org_id = await create_org(alice)
    demote = await alice.client.patch(
        f"/api/v1/orgs/{org_id}/members/{alice.id}", json={"role": "viewer"}
    )
    assert demote.status_code == 409
    leave = await alice.client.delete(f"/api/v1/orgs/{org_id}/members/{alice.id}")
    assert leave.status_code == 409


async def test_promote_then_old_admin_can_leave(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    org_id = await create_org(alice)
    await add_member(alice, org_id, bob.email, "viewer")
    await verify_email(bob.email)
    promote = await alice.client.patch(
        f"/api/v1/orgs/{org_id}/members/{bob.id}", json={"role": "admin"}
    )
    assert promote.json()["role"] == "admin"
    assert (
        await alice.client.delete(f"/api/v1/orgs/{org_id}/members/{alice.id}")
    ).status_code == 204
    assert (await alice.client.get(f"/api/v1/orgs/{org_id}")).status_code == 404


async def test_viewer_can_leave(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    org_id = await create_org(alice)
    await add_member(alice, org_id, bob.email)
    assert (await bob.client.delete(f"/api/v1/orgs/{org_id}/members/{bob.id}")).status_code == 204


@pytest.mark.parametrize("role", ["owner", "ADMIN", "", None])
async def test_invalid_roles_are_rejected(make_user: MakeUser, role: str | None) -> None:
    alice = await make_user("alice@example.com")
    await make_user("bob@example.com")
    org_id = await create_org(alice)
    response = await alice.client.post(
        f"/api/v1/orgs/{org_id}/members", json={"email": "bob@example.com", "role": role}
    )
    assert response.status_code == 422


# ------------------------------------------------------------------ projects
async def test_project_names_unique_per_org_case_insensitive(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    org_id = await create_org(alice)
    await create_project(alice, org_id, "Shop")
    clash = await alice.client.post(f"/api/v1/orgs/{org_id}/projects", json={"name": "shop"})
    assert clash.status_code == 409
    other_org = await create_org(alice, "Other")
    await create_project(alice, other_org, "Shop")  # fine in a different organization


async def test_name_is_validated(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    for name in ["", "   ", "x" * 81]:
        response = await alice.client.post("/api/v1/orgs", json={"name": name})
        assert response.status_code == 422, name


# ------------------------------------------------------------------ API keys
async def test_api_key_lifecycle(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    org_id = await create_org(alice)
    project_id = await create_project(alice, org_id)
    url = f"/api/v1/projects/{project_id}/api-key"

    assert (await alice.client.get(url)).json()["active"] is False
    created = await alice.client.post(url)
    assert created.status_code == 201
    key = created.json()["key"]
    assert key.startswith("aegis_")
    assert len(key) == 58

    status = (await alice.client.get(url)).json()
    assert status["active"] is True
    assert key not in str(status)  # the full key is never shown again
    assert key[:14] in status["prefix"]

    regenerated = (await alice.client.post(url)).json()["key"]
    assert regenerated != key

    assert (await alice.client.delete(url)).status_code == 204
    assert (await alice.client.get(url)).json()["active"] is False
    listed = (await alice.client.get(f"/api/v1/orgs/{org_id}/projects")).json()
    assert listed[0]["hasApiKey"] is False


async def test_unverified_account_cannot_become_admin(make_user: MakeUser) -> None:
    """Pre-account hijacking guard: someone who registered a colleague's address before the
    colleague did (no proof of ownership) must not be handed control of the organization."""
    alice = await make_user("alice@example.com")
    squatter = await make_user("bob@example.com")
    await unverify(squatter.email)
    org_id = await create_org(alice)
    members_url = f"/api/v1/orgs/{org_id}/members"

    as_admin = await alice.client.post(members_url, json={"email": squatter.email, "role": "admin"})
    assert as_admin.status_code == 422
    assert as_admin.json()["error"]["code"] == "email_unverified"
    assert len((await alice.client.get(members_url)).json()) == 1  # nothing was created

    await add_member(alice, org_id, squatter.email, "viewer")
    members = {m["user"]["email"]: m for m in (await alice.client.get(members_url)).json()}
    assert members["bob@example.com"]["user"]["emailVerified"] is False  # admins can see it

    promote = await alice.client.patch(f"{members_url}/{squatter.id}", json={"role": "admin"})
    assert promote.status_code == 422
    assert promote.json()["error"]["code"] == "email_unverified"

    await verify_email(squatter.email)
    promote = await alice.client.patch(f"{members_url}/{squatter.id}", json={"role": "admin"})
    assert promote.status_code == 200
    assert promote.json()["user"]["emailVerified"] is True
