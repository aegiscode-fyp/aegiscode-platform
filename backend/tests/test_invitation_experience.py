"""GitHub-style invitations: the email, the invitation page data, decline, and in-app invites."""

from collections.abc import Awaitable, Callable

from fastapi import FastAPI

from app.modules.audit.models import AuditEvent
from app.modules.invitations.models import Invitation
from tests.conftest import ApiClient, SignedInUser
from tests.test_email_flows import last_email, token_from
from tests.test_organizations import create_org, create_project, unverify, verify_email

MakeUser = Callable[[str], Awaitable[SignedInUser]]


async def admin_and_org(
    make_user: MakeUser, org_name: str = "Demo Lab"
) -> tuple[SignedInUser, str]:
    admin = await make_user("admin@example.com")
    await verify_email(admin.email)
    return admin, await create_org(admin, org_name)


async def invite(admin: SignedInUser, org_id: str, email: str) -> None:
    response = await admin.client.post(
        f"/api/v1/orgs/{org_id}/invitations", json={"email": email, "role": "viewer"}
    )
    assert response.status_code == 201, response.text


async def test_the_email_reads_like_a_github_invitation(app: FastAPI, make_user: MakeUser) -> None:
    admin, org_id = await admin_and_org(make_user, 'Lab <b onmouseover="x">')
    await invite(admin, org_id, "sara@example.com")
    email = last_email(app, "invitation")
    assert email.subject == "You have been invited to join an organization on AegisCode"
    assert "has invited you to join the" in email.html
    assert "View invitation" in email.html
    assert "intended for" in email.html
    assert "sara@example.com" in email.html
    assert "expire in 7 days" in email.html
    # Names chosen by users are escaped in the HTML.
    assert "<b onmouseover" not in email.html
    assert "&lt;b onmouseover=&quot;x&quot;&gt;" in email.html
    assert "accept or decline" in email.text


async def test_the_invitation_page_shows_who_and_where(
    app: FastAPI, make_user: MakeUser, client: ApiClient
) -> None:
    admin, org_id = await admin_and_org(make_user)
    await create_project(admin, org_id)
    await invite(admin, org_id, "sara@example.com")
    token = token_from(last_email(app, "invitation"))
    preview = (await client.post("/api/v1/invitations/lookup", json={"token": token})).json()
    assert preview["orgName"] == "Demo Lab"
    assert (preview["orgMemberCount"], preview["orgProjectCount"]) == (1, 1)
    assert preview["inviterName"] == "Test User"
    assert "inviterAvatarUrl" in preview
    assert preview["invitedAt"] < preview["expiresAt"]


async def test_decline_with_the_link_needs_no_account(
    app: FastAPI, make_user: MakeUser, client: ApiClient
) -> None:
    admin, org_id = await admin_and_org(make_user)
    await invite(admin, org_id, "sara@example.com")
    token = token_from(last_email(app, "invitation"))
    assert (
        await client.post("/api/v1/invitations/decline", json={"token": token})
    ).status_code == 204
    assert await Invitation.find_all().count() == 0
    # The link is dead now, and the admins see the decline in the activity log.
    again = await client.post("/api/v1/invitations/lookup", json={"token": token})
    assert again.status_code == 422
    entry = await AuditEvent.find_one({"action": "invitation.declined"})
    assert entry is not None
    assert entry.details["email"] == "sa•••@example.com"


async def test_signed_in_people_see_and_answer_their_invitations(make_user: MakeUser) -> None:
    admin, org_id = await admin_and_org(make_user)
    other_org = await create_org(admin, "Other Lab")
    sara = await make_user("sara@example.com")
    await invite(admin, org_id, sara.email)
    await invite(admin, other_org, sara.email)

    mine = (await sara.client.get("/api/v1/invitations/mine")).json()
    assert sorted(i["orgName"] for i in mine) == ["Demo Lab", "Other Lab"]
    by_org = {i["orgName"]: i["id"] for i in mine}

    # Someone else cannot answer Sara's invitation, even with its id.
    mallory = await make_user("mallory@example.com")
    stolen = await mallory.client.post(f"/api/v1/invitations/{by_org['Demo Lab']}/accept")
    assert stolen.status_code == 404

    joined = await sara.client.post(f"/api/v1/invitations/{by_org['Demo Lab']}/accept")
    assert joined.status_code == 200
    assert joined.json()["orgName"] == "Demo Lab"
    assert (await sara.client.get(f"/api/v1/orgs/{org_id}")).status_code == 200
    declined = await sara.client.post(f"/api/v1/invitations/{by_org['Other Lab']}/decline")
    assert declined.status_code == 204
    assert (await sara.client.get(f"/api/v1/orgs/{other_org}")).status_code == 404
    assert (await sara.client.get("/api/v1/invitations/mine")).json() == []


async def test_an_unproven_address_sees_no_invitations(make_user: MakeUser) -> None:
    admin, org_id = await admin_and_org(make_user)
    squatter = await make_user("sara@example.com")
    await unverify(squatter.email)  # registered before sign-up codes, never confirmed
    await invite(admin, org_id, squatter.email)
    assert (await squatter.client.get("/api/v1/invitations/mine")).json() == []
    invitation = await Invitation.find_one(Invitation.email == squatter.email)
    assert invitation is not None
    refused = await squatter.client.post(f"/api/v1/invitations/{invitation.id}/accept")
    assert refused.status_code == 404
