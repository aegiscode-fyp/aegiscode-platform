"""GitHub sign-in, and linking / unlinking Google or GitHub from the account page.

GitHub itself is replaced by a fake provider; `identity_from_api` is tested on raw API shapes.
"""

from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi import FastAPI

from app.core.exceptions import UnauthorizedError
from app.core.security import pkce_challenge
from app.modules.auth.dependencies import get_github_provider, get_google_provider
from app.modules.auth.github import identity_from_api
from app.modules.auth.oauth import OAuthIdentity
from tests.conftest import ORIGIN, PASSWORD, ApiClient, sign_up, sign_up_unverified

ME = "/api/v1/auth/me"


class FakeProvider:
    def __init__(
        self, identity: OAuthIdentity, host: str = "https://github.com/login/oauth"
    ) -> None:
        self.identity = identity
        self.host = host
        self.challenge = ""
        self.received: dict[str, str] = {}
        self.fail_with: Exception | None = None

    def authorization_url(self, *, state: str, nonce: str, code_challenge: str) -> str:
        self.challenge = code_challenge
        return f"{self.host}/authorize?state={state}"

    async def exchange_code(self, *, code: str, code_verifier: str, nonce: str) -> OAuthIdentity:
        self.received = {"code": code, "code_verifier": code_verifier}
        if self.fail_with:
            raise self.fail_with
        return self.identity


def gh(
    email: str = "dev@example.com", *, sub: str = "583231", verified: bool = True
) -> OAuthIdentity:
    return OAuthIdentity(
        sub=sub,
        email=email,
        email_verified=verified,
        name="Octo Dev",
        picture="https://avatars.githubusercontent.com/u/583231?v=4",
    )


def use(app: FastAPI, github: FakeProvider | None, google: FakeProvider | None = None) -> None:
    app.dependency_overrides[get_github_provider] = lambda: github
    app.dependency_overrides[get_google_provider] = lambda: google


def state_of(url: str) -> str:
    return parse_qs(urlsplit(url).query)["state"][0]


async def github_sign_in(client: ApiClient, next_path: str | None = None) -> httpx.Response:
    params = {"next": next_path} if next_path else None
    start = await client.get("/api/v1/auth/github/login", params=params)
    assert start.status_code == 302
    return await client.get(
        "/api/v1/auth/github/callback",
        params={"code": "c0de", "state": state_of(start.headers["location"])},
    )


# ------------------------------------------------------------------ sign-in
async def test_github_sign_up_creates_account(app: FastAPI, client: ApiClient) -> None:
    fake = FakeProvider(gh())
    use(app, fake)
    response = await github_sign_in(client, "/orgs/abc")
    assert response.status_code == 302
    assert response.headers["location"] == f"{ORIGIN}/orgs/abc"
    assert pkce_challenge(fake.received["code_verifier"]) == fake.challenge

    me = (await client.get(ME)).json()["user"]
    assert me["email"] == "dev@example.com"
    assert me["githubLinked"] is True
    assert me["googleLinked"] is False
    assert me["hasPassword"] is False
    assert me["emailVerified"] is True
    assert me["avatarUrl"].startswith("https://avatars.githubusercontent.com/")


async def test_providers_lists_github(app: FastAPI, client: ApiClient) -> None:
    body = (await client.get("/api/v1/auth/providers")).json()
    assert body["github"] is False  # no GITHUB_CLIENT_ID in the test settings
    assert "google" in body


async def test_github_disabled_returns_404(app: FastAPI, client: ApiClient) -> None:
    use(app, None)
    assert (await client.get("/api/v1/auth/github/login")).status_code == 404
    assert (await client.get("/api/v1/auth/github/callback")).status_code == 404


async def test_github_unverified_email_is_refused(app: FastAPI, client: ApiClient) -> None:
    use(app, FakeProvider(gh(verified=False)))
    response = await github_sign_in(client)
    assert response.headers["location"] == f"{ORIGIN}/login?error=github_email_unverified"
    assert (await client.get(ME)).status_code == 401


async def test_github_cancel_and_wrong_state(app: FastAPI, client: ApiClient) -> None:
    use(app, FakeProvider(gh()))
    start = await client.get("/api/v1/auth/github/login")
    cancelled = await client.get(
        "/api/v1/auth/github/callback", params={"error": "access_denied", "state": "x"}
    )
    assert cancelled.headers["location"].endswith("error=github_cancelled")
    start = await client.get("/api/v1/auth/github/login")
    assert state_of(start.headers["location"])
    wrong = await client.get(
        "/api/v1/auth/github/callback", params={"code": "c", "state": "attacker"}
    )
    assert wrong.headers["location"].endswith("error=github_failed")


async def test_google_state_cookie_cannot_finish_a_github_login(
    app: FastAPI, client: ApiClient
) -> None:
    """The state cookie is scoped to one provider's path and names its provider."""
    google = FakeProvider(gh(sub="g-1"), host="https://accounts.google.com/o/oauth2/v2")
    use(app, FakeProvider(gh()), google)
    start = await client.get("/api/v1/auth/google/login")
    response = await client.get(
        "/api/v1/auth/github/callback",
        params={"code": "c", "state": state_of(start.headers["location"])},
    )
    assert response.headers["location"].endswith("error=github_failed")
    assert (await client.get(ME)).status_code == 401


@pytest.mark.parametrize(
    "failure",
    [
        UnauthorizedError("x", code="github_exchange_failed"),
        httpx.ConnectError("github down"),
        ValueError("not json"),
    ],
)
async def test_github_exchange_failure_is_a_clean_redirect(
    app: FastAPI, client: ApiClient, failure: Exception
) -> None:
    fake = FakeProvider(gh())
    fake.fail_with = failure
    use(app, fake)
    response = await github_sign_in(client)
    assert response.headers["location"] == f"{ORIGIN}/login?error=github_failed"


async def test_github_links_to_existing_verified_account_by_email(
    app: FastAPI, client: ApiClient, client_factory: type[ApiClient]
) -> None:
    """Google first, then GitHub with the same verified address: one account."""
    google = FakeProvider(gh(sub="g-1"), host="https://accounts.google.com/o/oauth2/v2")
    use(app, FakeProvider(gh()), google)
    start = await client.get("/api/v1/auth/google/login")
    await client.get(
        "/api/v1/auth/google/callback",
        params={"code": "c", "state": state_of(start.headers["location"])},
    )
    first = (await client.get(ME)).json()["user"]

    async with client_factory() as other:
        await other.get("/api/v1/auth/csrf")
        await github_sign_in(other)
        me = (await other.get(ME)).json()["user"]
    assert me["id"] == first["id"]
    assert me["googleLinked"] is True
    assert me["githubLinked"] is True


async def test_github_pre_account_takeover_is_defused(
    app: FastAPI, client: ApiClient, client_factory: type[ApiClient]
) -> None:
    attacker = await sign_up_unverified(client, "victim@example.com")
    async with client_factory() as victim:
        await victim.get("/api/v1/auth/csrf")
        use(app, FakeProvider(gh("victim@example.com")))
        await github_sign_in(victim)
        me = (await victim.get(ME)).json()["user"]
        assert me["id"] == attacker.id
        assert me["hasPassword"] is False
    assert (await attacker.client.get(ME)).status_code == 401
    login = await attacker.client.post(
        "/api/v1/auth/login", json={"email": "victim@example.com", "password": PASSWORD}
    )
    assert login.status_code == 401


async def test_linked_account_signs_in_even_if_email_is_unverified_later(
    app: FastAPI, client: ApiClient
) -> None:
    """Found by GitHub account id: the email check only guards matching and creating."""
    use(app, FakeProvider(gh()))
    await github_sign_in(client)
    first = (await client.get(ME)).json()["user"]["id"]
    await client.post("/api/v1/auth/logout")
    await client.get("/api/v1/auth/csrf")
    use(app, FakeProvider(gh("changed@example.com", verified=False)))
    response = await github_sign_in(client)
    assert response.headers["location"] == f"{ORIGIN}/orgs"
    me = (await client.get(ME)).json()["user"]
    assert me["id"] == first
    assert me["email"] == "dev@example.com"  # the stored address is not replaced


async def test_race_on_unique_index_is_a_clean_redirect(app: FastAPI, client: ApiClient) -> None:
    from pymongo.errors import DuplicateKeyError

    fake = FakeProvider(gh())
    fake.fail_with = DuplicateKeyError("E11000 duplicate key")
    use(app, fake)
    response = await github_sign_in(client)
    assert response.headers["location"] == f"{ORIGIN}/login?error=github_failed"


# ------------------------------------------------------------------ link / unlink
async def start_link(client: ApiClient, provider: str = "github") -> httpx.Response:
    return await client.post(f"/api/v1/auth/{provider}/link")


async def finish_link(client: ApiClient, url: str, provider: str = "github") -> httpx.Response:
    return await client.get(
        f"/api/v1/auth/{provider}/callback", params={"code": "c", "state": state_of(url)}
    )


async def test_link_github_to_password_account(app: FastAPI, client: ApiClient) -> None:
    user = await sign_up(client, "owner@example.com")
    use(app, FakeProvider(gh("someone-else@example.com", verified=False)))
    started = await start_link(user.client)
    assert started.status_code == 200
    url = started.json()["url"]
    assert url.startswith("https://github.com/login/oauth/authorize?")

    done = await finish_link(user.client, url)
    assert done.headers["location"] == f"{ORIGIN}/account?linked=github"
    me = (await user.client.get(ME)).json()["user"]
    assert me["githubLinked"] is True
    assert me["email"] == "owner@example.com"  # the GitHub address does not replace it

    # GitHub sign-in now opens this account, even though the emails differ.
    await user.client.post("/api/v1/auth/logout")
    await user.client.get("/api/v1/auth/csrf")
    use(app, FakeProvider(gh("someone-else@example.com")))
    await github_sign_in(user.client)
    assert (await user.client.get(ME)).json()["user"]["id"] == user.id


async def test_link_needs_sign_in_and_csrf(app: FastAPI, client: ApiClient) -> None:
    use(app, FakeProvider(gh()))
    await client.get("/api/v1/auth/csrf")
    assert (await start_link(client)).status_code == 401  # not signed in
    user = await sign_up(client, "csrf@example.com")
    no_csrf = await user.client.post("/api/v1/auth/github/link", extensions={"no_csrf": True})
    assert no_csrf.status_code == 403


async def test_link_refuses_a_github_account_owned_by_someone_else(
    app: FastAPI, client: ApiClient, client_factory: type[ApiClient]
) -> None:
    use(app, FakeProvider(gh("first@example.com")))
    await github_sign_in(client)  # first@ now owns GitHub account 583231

    async with client_factory() as other_client:
        other = await sign_up(other_client, "second@example.com")
        url = (await start_link(other.client)).json()["url"]
        done = await finish_link(other.client, url)
        assert done.headers["location"] == f"{ORIGIN}/account?error=github_already_linked"
        assert (await other.client.get(ME)).json()["user"]["githubLinked"] is False


async def test_link_started_by_a_session_that_ended_cannot_finish(
    app: FastAPI, client: ApiClient
) -> None:
    user = await sign_up(client, "ended@example.com")
    use(app, FakeProvider(gh()))
    url = (await start_link(user.client)).json()["url"]
    await user.client.post("/api/v1/auth/logout")
    done = await finish_link(user.client, url)
    assert done.headers["location"] == f"{ORIGIN}/account?error=github_failed"


async def test_unlink_keeps_at_least_one_way_to_sign_in(app: FastAPI, client: ApiClient) -> None:
    use(app, FakeProvider(gh()))
    await github_sign_in(client)  # GitHub-only account, no password
    await client.get("/api/v1/auth/csrf")
    refused = await client.post("/api/v1/auth/github/unlink")
    assert refused.status_code == 409
    assert refused.json()["error"]["code"] == "last_sign_in_method"

    set_password = await client.post("/api/v1/auth/password", json={"newPassword": PASSWORD})
    assert set_password.status_code == 204, set_password.text
    ok = await client.post("/api/v1/auth/github/unlink")
    assert ok.status_code == 200
    assert ok.json()["githubLinked"] is False


async def test_unknown_provider_is_rejected(app: FastAPI, client: ApiClient) -> None:
    user = await sign_up(client, "x@example.com")
    assert (await user.client.post("/api/v1/auth/gitlab/link")).status_code in (404, 422)


# ------------------------------------------------------------------ GitHub API shapes
EMAILS = [
    {"email": "old@example.com", "primary": False, "verified": True, "visibility": None},
    {"email": "Dev@Example.com", "primary": True, "verified": True, "visibility": "private"},
]


def test_identity_uses_primary_email_and_numeric_id() -> None:
    user = {
        "id": 583231,
        "login": "octocat",
        "name": None,
        "avatar_url": "https://avatars.githubusercontent.com/u/583231?v=4",
    }
    identity = identity_from_api(user, EMAILS)
    assert identity.sub == "583231"
    assert identity.email == "dev@example.com"
    assert identity.email_verified is True
    assert identity.name == "octocat"  # falls back to the login


def test_identity_unverified_primary_is_not_verified() -> None:
    emails = [{"email": "dev@example.com", "primary": True, "verified": False}]
    assert identity_from_api({"id": 1}, emails).email_verified is False


@pytest.mark.parametrize(
    ("user", "emails"),
    [
        ({"id": "583231"}, EMAILS),  # id must be an int
        ({"id": True}, EMAILS),
        ({"id": 0}, EMAILS),
        ({}, EMAILS),
        ({"id": 1}, []),  # no primary email
        ({"id": 1}, [{"email": "not-an-email", "primary": True, "verified": True}]),
        ({"id": 1}, {"message": "Bad credentials"}),
        ([], EMAILS),
    ],
)
def test_identity_rejects_bad_api_answers(user: Any, emails: Any) -> None:
    with pytest.raises(UnauthorizedError):
        identity_from_api(user, emails)


def test_identity_drops_avatar_from_other_hosts() -> None:
    user = {"id": 1, "avatar_url": "https://evil.example/a.png"}
    assert identity_from_api(user, EMAILS).picture is None
