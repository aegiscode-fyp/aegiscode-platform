"""Add members GitHub-style: search accounts while typing, pick one, it gets an emailed invite."""

from collections.abc import Awaitable, Callable

from fastapi import FastAPI

from tests.conftest import ApiClient, SignedInUser, outbox, sign_up
from tests.test_email_flows import last_email, token_from
from tests.test_invitations import verified_admin_with_org
from tests.test_organizations import add_member

MakeUser = Callable[[str], Awaitable[SignedInUser]]


async def named_user(
    client_factory: Callable[[], ApiClient], email: str, name: str
) -> SignedInUser:
    client = client_factory()
    return await sign_up(client, email, name)


async def search(admin: SignedInUser, org_id: str, q: str) -> list[dict]:  # type: ignore[type-arg]
    response = await admin.client.get(f"/api/v1/orgs/{org_id}/member-search", params={"q": q})
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    body: list[dict] = response.json()  # type: ignore[type-arg]
    return body


async def test_search_by_name_or_email_start_with_hidden_emails(
    make_user: MakeUser, client_factory: Callable[[], ApiClient]
) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    bob = await named_user(client_factory, "bob.khan@example.com", "Bob Khan")
    await named_user(client_factory, "sara@example.com", "Sara Ahmed")
    try:
        by_last_name = await search(admin, org_id, "kha")
        assert [(r["name"], r["emailHint"], r["status"]) for r in by_last_name] == [
            ("Bob Khan", "bo•••@example.com", "available")
        ]
        assert by_last_name[0]["id"] == bob.id
        assert [r["name"] for r in await search(admin, org_id, "sar")] == ["Sara Ahmed"]
        # Half-typed address: prefix match, still hidden. Exact address: shown in full.
        assert [r["emailHint"] for r in await search(admin, org_id, "bob.khan@ex")] == [
            "bo•••@example.com"
        ]
        assert [r["emailHint"] for r in await search(admin, org_id, "BOB.KHAN@example.com")] == [
            "bob.khan@example.com"
        ]
        assert await search(admin, org_id, "nobody") == []
    finally:
        await bob.client.aclose()


async def test_search_text_is_literal_and_bounded(make_user: MakeUser) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    for q in (".*", "a|b", "(", "[a-z]+", "\\"):
        response = await admin.client.get(f"/api/v1/orgs/{org_id}/member-search", params={"q": q})
        assert response.status_code in (200, 422), (q, response.status_code)
        if response.status_code == 200:
            assert response.json() == [], q  # never "match everything"
    for q in ("a", "", "x" * 101):
        response = await admin.client.get(f"/api/v1/orgs/{org_id}/member-search", params={"q": q})
        assert response.status_code == 422, q
    operator = await admin.client.get(
        f"/api/v1/orgs/{org_id}/member-search", params={"q[$ne]": "x"}
    )
    assert operator.status_code == 422


async def test_pick_an_account_to_invite_it_by_email(
    app: FastAPI, make_user: MakeUser, client_factory: Callable[[], ApiClient]
) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    viewer = await make_user("viewer@example.com")
    await add_member(admin, org_id, viewer.email)
    bob = await named_user(client_factory, "bob@example.com", "Bob Khan")
    try:
        response = await admin.client.post(
            f"/api/v1/orgs/{org_id}/invitations", json={"userId": bob.id, "role": "viewer"}
        )
        assert response.status_code == 201, response.text
        # The admin never learns the full address of someone picked from the search...
        assert response.json()["email"] == "b•••@example.com"
        assert response.json()["inviteeName"] == "Bob Khan"
        listed = (await admin.client.get(f"/api/v1/orgs/{org_id}/invitations")).json()
        assert [(i["email"], i["inviteeName"], i["inviteeId"]) for i in listed] == [
            ("b•••@example.com", "Bob Khan", bob.id)
        ]
        activity = (await admin.client.get(f"/api/v1/orgs/{org_id}/audit-log")).text
        assert "bob@example.com" not in activity
        # ...but the email itself goes to the real address.
        email = last_email(app, "invitation")
        assert email.to == "bob@example.com"

        assert [r["status"] for r in await search(admin, org_id, "bob")] == ["invited"]
        # The viewer and the admin ("Test User") already belong.
        assert {r["status"] for r in await search(admin, org_id, "test")} == {"member"}

        # Bob accepts through the emailed link and becomes a member.
        accepted = await bob.client.post(
            "/api/v1/invitations/accept", json={"token": token_from(email)}
        )
        assert accepted.status_code == 200, accepted.text
        assert {r["name"]: r["status"] for r in await search(admin, org_id, "bob")} == {
            "Bob Khan": "member"
        }
    finally:
        await bob.client.aclose()


async def test_invite_needs_exactly_one_target_and_a_real_account(
    app: FastAPI, make_user: MakeUser
) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    url = f"/api/v1/orgs/{org_id}/invitations"
    sent = len(outbox(app))
    for body in (
        {"role": "viewer"},
        {"email": "a@example.com", "userId": admin.id},
        {"userId": "not-an-id"},
    ):
        assert (await admin.client.post(url, json=body)).status_code == 422, body
    assert (await admin.client.post(url, json={"userId": "0" * 24})).status_code == 404
    assert len(outbox(app)) == sent  # nothing was emailed


async def test_only_admins_search(make_user: MakeUser) -> None:
    admin, org_id = await verified_admin_with_org(make_user)
    viewer = await make_user("viewer@example.com")
    stranger = await make_user("stranger@example.com")
    await add_member(admin, org_id, viewer.email)
    url = f"/api/v1/orgs/{org_id}/member-search"
    assert (await viewer.client.get(url, params={"q": "ad"})).status_code == 403
    assert (await stranger.client.get(url, params={"q": "ad"})).status_code == 404
