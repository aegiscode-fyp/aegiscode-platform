"""Deleting your own account permanently (GitHub-style)."""

from collections.abc import Awaitable, Callable

import httpx
from beanie import PydanticObjectId
from fastapi import FastAPI

from app.modules.audit.models import AuditEvent
from app.modules.auth.models import Session
from app.modules.invitations.models import Invitation
from app.modules.organizations.models import Membership, Organization
from app.modules.users.models import User
from tests.conftest import PASSWORD, ApiClient, SignedInUser, outbox, sign_up
from tests.test_organizations import add_member, create_org, verify_email

MakeUser = Callable[[str], Awaitable[SignedInUser]]


def delete_me(user: SignedInUser, **body: str | None) -> Awaitable[httpx.Response]:
    return user.client.request("DELETE", "/api/v1/auth/me", json=body)


async def test_delete_account_removes_it_and_what_only_you_had(
    app: FastAPI, make_user: MakeUser, client_factory: Callable[[], ApiClient]
) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    for u in (alice, bob):
        await verify_email(u.email)
    await create_org(alice, "Alice Solo")  # only Alice: deleted with her
    shared = await create_org(bob, "Bob Team")  # Bob stays admin: Alice just leaves
    await add_member(bob, shared, alice.email, role="admin")
    other = await bob.client.post(  # someone invited Alice elsewhere: invitation goes
        "/api/v1/orgs/" + await create_org(bob, "Bob Other") + "/invitations",
        json={"email": alice.email, "role": "viewer"},
    )
    assert other.status_code == 201
    async with client_factory() as second_browser:  # Alice is signed in twice
        await second_browser.get("/api/v1/auth/csrf")
        login = await second_browser.post(
            "/api/v1/auth/login", json={"email": alice.email, "password": PASSWORD}
        )
        assert login.status_code == 200

        plan = (await alice.client.get("/api/v1/auth/me/deletion")).json()
        assert [o["name"] for o in plan["deletes"]] == ["Alice Solo"]
        assert [o["name"] for o in plan["leaves"]] == ["Bob Team"]
        assert plan["blockedBy"] == []
        assert plan["needsPassword"] is True

        wrong_email = await delete_me(alice, confirmEmail="bob@example.com", password=PASSWORD)
        assert wrong_email.status_code == 422
        wrong_password = await delete_me(alice, confirmEmail=alice.email, password="nope-nope")
        assert wrong_password.status_code == 401
        assert await User.find(User.email == alice.email).count() == 1

        done = await delete_me(alice, confirmEmail=" Alice@Example.com ", password=PASSWORD)
        assert done.status_code == 204
        assert "aegis_access" not in alice.client.cookies  # cookies cleared
        # Signed out everywhere, and the account no longer exists.
        assert (await second_browser.get("/api/v1/auth/me")).status_code == 401
    assert await User.find(User.email == alice.email).count() == 0
    assert await Session.find({"user_id": PydanticObjectId(alice.id)}).count() == 0
    names = sorted(o.name for o in await Organization.find_all().to_list())
    assert names == ["Bob Other", "Bob Team"]
    assert await Membership.find({"user_id": {"$ne": None}}).count() == 2  # Bob's two
    assert await Invitation.find(Invitation.email == alice.email).count() == 0
    left = await AuditEvent.find({"action": "member.left"}).to_list()
    assert [(e.details.get("member"), e.details.get("reason")) for e in left] == [
        ("Test User", "account_deleted")
    ]
    assert outbox(app)[-1].kind == "account_deleted"
    assert outbox(app)[-1].to == alice.email
    # The address can be used for a new account.
    async with client_factory() as fresh:
        await sign_up(fresh, alice.email)


async def test_the_only_admin_of_a_team_must_hand_over_first(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    await verify_email(bob.email)
    org_id = await create_org(alice, "Team")
    await add_member(alice, org_id, bob.email)

    plan = (await alice.client.get("/api/v1/auth/me/deletion")).json()
    assert [o["name"] for o in plan["blockedBy"]] == ["Team"]
    refused = await delete_me(alice, confirmEmail=alice.email, password=PASSWORD)
    assert refused.status_code == 409
    assert refused.json()["error"]["code"] == "sole_admin"
    assert "“Team”" in refused.json()["error"]["message"]
    assert await User.find(User.email == alice.email).count() == 1

    promote = await alice.client.patch(
        f"/api/v1/orgs/{org_id}/members/{bob.id}", json={"role": "admin"}
    )
    assert promote.status_code == 200
    assert (await delete_me(alice, confirmEmail=alice.email, password=PASSWORD)).status_code == 204
    assert (await bob.client.get(f"/api/v1/orgs/{org_id}/members")).json()[0]["user"][
        "id"
    ] == bob.id


async def test_google_or_github_only_accounts_confirm_with_their_email(
    make_user: MakeUser,
) -> None:
    alice = await make_user("alice@example.com")
    user = await User.find_one(User.email == alice.email)
    assert user is not None
    user.password_hash = None  # as after signing up with Google
    await user.save()
    assert (await alice.client.get("/api/v1/auth/me/deletion")).json()["needsPassword"] is False
    assert (await delete_me(alice, confirmEmail=alice.email)).status_code == 204
