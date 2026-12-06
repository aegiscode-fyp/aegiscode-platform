"""Invitations by email: who may invite, who may accept, and what a link is worth."""

from collections.abc import Awaitable, Callable

from fastapi import FastAPI

from app.modules.users.models import User
from tests.conftest import ApiClient, SignedInUser, outbox, sign_up
from tests.test_email_flows import last_email, token_from
from tests.test_organizations import create_org, unverify, verify_email

MakeUser = Callable[[str], Awaitable[SignedInUser]]


async def verified_admin_with_org(make_user: MakeUser, email: str = "admin@example.com"):  # type: ignore[no-untyped-def]
    admin = await make_user(email)
    await verify_email(email)
    org_id = await create_org(admin)
    return admin, org_id


async def invite(admin: SignedInUser, org_id: str, email: str, role: str = "viewer") -> dict:  # type: ignore[type-arg]
    response = await admin.client.post(
        f"/api/v1/orgs/{org_id}/invitations", json={"email": email, "role": role}
    )
    assert response.status_code == 201, response.text
    body: dict = response.json()  # type: ignore[type-arg]
    return body


async def test_invite_sign_up_and_accept(
    app: FastAPI, make_user: MakeUser, client_factory: Callable[[], ApiClient]
) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    created = await invite(admin, org_id, "New.Person@Example.com")
    assert created["email"] == "new.person@example.com"
    email = last_email(app, "invitation")
    assert email.to == "new.person@example.com"
    assert "/invite#token=" in email.text
    token = token_from(email)

    listed = (await admin.client.get(f"/api/v1/orgs/{org_id}/invitations")).json()
    assert [i["email"] for i in listed] == ["new.person@example.com"]

    async with client_factory() as guest:
        await guest.get("/api/v1/auth/csrf")
        preview = await guest.post("/api/v1/invitations/lookup", json={"token": token})
        assert preview.status_code == 200
        assert preview.json()["orgName"] == "FAST FYP"
        assert preview.json()["role"] == "viewer"

        # Not signed in yet: accepting needs an account with the invited address.
        assert (
            await guest.post("/api/v1/invitations/accept", json={"token": token})
        ).status_code == 401

        await sign_up(guest, "new.person@example.com")
        accepted = await guest.post("/api/v1/invitations/accept", json={"token": token})
        assert accepted.status_code == 200, accepted.text
        assert accepted.json()["orgId"] == org_id
        assert accepted.json()["alreadyMember"] is False

        me = (await guest.get("/api/v1/auth/me")).json()["user"]
        assert me["emailVerified"] is True  # the link proved the inbox
        orgs = (await guest.get("/api/v1/orgs")).json()
        assert [(o["id"], o["myRole"]) for o in orgs] == [(org_id, "viewer")]

        again = await guest.post("/api/v1/invitations/accept", json={"token": token})
        assert again.json()["error"]["code"] == "invalid_link"

    assert (await admin.client.get(f"/api/v1/orgs/{org_id}/invitations")).json() == []


async def test_link_cannot_be_used_by_another_account(app: FastAPI, make_user: MakeUser) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    await invite(admin, org_id, "invited@example.com", role="admin")
    token = token_from(last_email(app, "invitation"))

    other = await make_user("forwarded-to@example.com")
    response = await other.client.post("/api/v1/invitations/accept", json={"token": token})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "invitation_email_mismatch"
    assert (await other.client.get("/api/v1/orgs")).json() == []

    # The failed attempt did not use up the link.
    invited = await make_user("invited@example.com")
    ok = await invited.client.post("/api/v1/invitations/accept", json={"token": token})
    assert ok.status_code == 200
    assert ok.json()["role"] == "admin"


async def test_only_verified_admins_invite(make_user: MakeUser) -> None:
    unverified = await make_user("fresh@example.com")
    await unverify(unverified.email)
    org_id = await create_org(unverified)
    response = await unverified.client.post(
        f"/api/v1/orgs/{org_id}/invitations", json={"email": "x@example.com"}
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "inviter_unverified"

    admin, org_id = await verified_admin_with_org(make_user)
    viewer = await make_user("viewer@example.com")
    await admin.client.post(
        f"/api/v1/orgs/{org_id}/members", json={"email": "viewer@example.com", "role": "viewer"}
    )
    await verify_email("viewer@example.com")
    forbidden = await viewer.client.post(
        f"/api/v1/orgs/{org_id}/invitations", json={"email": "x@example.com"}
    )
    assert forbidden.status_code == 403
    assert (await viewer.client.get(f"/api/v1/orgs/{org_id}/invitations")).status_code == 403

    outsider = await make_user("outsider@example.com")
    await verify_email("outsider@example.com")
    hidden = await outsider.client.post(
        f"/api/v1/orgs/{org_id}/invitations", json={"email": "x@example.com"}
    )
    assert hidden.status_code == 404


async def test_revoke_and_reinvite_kill_the_old_link(app: FastAPI, make_user: MakeUser) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    first = await invite(admin, org_id, "late@example.com")
    first_token = token_from(last_email(app, "invitation"))

    await invite(admin, org_id, "late@example.com", role="admin")  # resend replaces it
    second_token = token_from(last_email(app, "invitation"))
    listed = (await admin.client.get(f"/api/v1/orgs/{org_id}/invitations")).json()
    assert len(listed) == 1
    assert listed[0]["role"] == "admin"

    invitee = await make_user("late@example.com")
    stale = await invitee.client.post("/api/v1/invitations/accept", json={"token": first_token})
    assert stale.json()["error"]["code"] == "invalid_link"

    revoke = await admin.client.delete(f"/api/v1/orgs/{org_id}/invitations/{listed[0]['id']}")
    assert revoke.status_code == 204
    revoked = await invitee.client.post("/api/v1/invitations/accept", json={"token": second_token})
    assert revoked.json()["error"]["code"] == "invalid_link"
    assert first["id"] != listed[0]["id"]


async def test_invitations_are_scoped_to_their_organization(make_user: MakeUser) -> None:
    admin_a, org_a = await verified_admin_with_org(make_user, "a@example.com")
    admin_b, org_b = await verified_admin_with_org(make_user, "b@example.com")
    created = await invite(admin_a, org_a, "target@example.com")

    # Admin of B uses A's invitation id through B's URL: not found, and nothing is deleted.
    response = await admin_b.client.delete(f"/api/v1/orgs/{org_b}/invitations/{created['id']}")
    assert response.status_code == 404
    assert len((await admin_a.client.get(f"/api/v1/orgs/{org_a}/invitations")).json()) == 1


async def test_inviting_a_member_conflicts(make_user: MakeUser) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    response = await admin.client.post(
        f"/api/v1/orgs/{org_id}/invitations", json={"email": "admin@example.com"}
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "already_member"


async def test_invitation_email_escapes_names(app: FastAPI, make_user: MakeUser) -> None:
    admin = await make_user("escape@example.com")
    await verify_email("escape@example.com")
    user = await User.find_one(User.email == "escape@example.com")
    assert user is not None
    user.name = "<b>Boss</b>"
    await user.save()
    org_id = await create_org(admin, '<script>alert("x")</script>')
    await invite(admin, org_id, "victim@example.com")
    email = last_email(app, "invitation")
    assert "<script>" not in email.html
    assert "<b>Boss" not in email.html
    assert "&lt;script&gt;" in email.html
    assert "script" not in email.subject.lower()


async def test_accept_needs_csrf_token(app: FastAPI, make_user: MakeUser) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    await invite(admin, org_id, "csrf@example.com")
    token = token_from(last_email(app, "invitation"))
    invitee = await make_user("csrf@example.com")
    response = await invitee.client.post(
        "/api/v1/invitations/accept", json={"token": token}, extensions={"no_csrf": True}
    )
    assert response.status_code == 403
    assert len(outbox(app)) >= 1
