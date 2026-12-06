"""Google sign-in flow, with Google itself replaced by a fake provider."""

from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi import FastAPI

from app.core.exceptions import UnauthorizedError
from app.core.security import pkce_challenge
from app.modules.auth.dependencies import get_google_provider
from app.modules.auth.google import identity_from_claims
from app.modules.auth.oauth import OAuthIdentity
from tests.conftest import ORIGIN, PASSWORD, ApiClient, sign_up_unverified

LOGIN_URL = "/api/v1/auth/google/login"
CALLBACK_URL = "/api/v1/auth/google/callback"
ME = "/api/v1/auth/me"


class FakeGoogle:
    def __init__(self, identity: OAuthIdentity) -> None:
        self.identity = identity
        self.received: dict[str, str] = {}
        self.challenge = ""

    def authorization_url(self, *, state: str, nonce: str, code_challenge: str) -> str:
        self.challenge = code_challenge
        return f"https://accounts.google.com/o/oauth2/v2/auth?state={state}&nonce={nonce}"

    async def exchange_code(self, *, code: str, code_verifier: str, nonce: str) -> OAuthIdentity:
        self.received = {"code": code, "code_verifier": code_verifier, "nonce": nonce}
        return self.identity


def identity(
    email: str = "g@example.com", *, sub: str = "google-sub-1", verified: bool = True
) -> OAuthIdentity:
    return OAuthIdentity(
        sub=sub,
        email=email,
        email_verified=verified,
        name="G User",
        picture="https://lh3.googleusercontent.com/a/photo",
    )


def use_fake(app: FastAPI, fake: FakeGoogle) -> None:
    app.dependency_overrides[get_google_provider] = lambda: fake


async def start(client: ApiClient, next_path: str | None = None) -> str:
    params = {"next": next_path} if next_path else None
    response = await client.get(LOGIN_URL, params=params)
    assert response.status_code == 302
    return parse_qs(urlsplit(response.headers["location"]).query)["state"][0]


async def test_google_sign_up_creates_account_and_session(app: FastAPI, client: ApiClient) -> None:
    fake = FakeGoogle(identity())
    use_fake(app, fake)
    state = await start(client)

    response = await client.get(CALLBACK_URL, params={"code": "abc", "state": state})
    assert response.status_code == 302
    assert response.headers["location"] == f"{ORIGIN}/orgs"
    # PKCE: the verifier sent to Google matches the challenge from the first leg.
    assert pkce_challenge(fake.received["code_verifier"]) == fake.challenge

    me = (await client.get(ME)).json()["user"]
    assert me["email"] == "g@example.com"
    assert me["googleLinked"] is True
    assert me["hasPassword"] is False


async def test_callback_with_wrong_state_is_rejected(app: FastAPI, client: ApiClient) -> None:
    use_fake(app, FakeGoogle(identity()))
    await start(client)
    response = await client.get(CALLBACK_URL, params={"code": "abc", "state": "attacker-state"})
    assert response.status_code == 302
    assert response.headers["location"] == f"{ORIGIN}/login?error=google_failed"
    assert (await client.get(ME)).status_code == 401


async def test_callback_without_state_cookie_is_rejected(app: FastAPI, client: ApiClient) -> None:
    """Login CSRF: an attacker cannot make a victim's browser finish the attacker's login."""
    use_fake(app, FakeGoogle(identity()))
    state = await start(client)
    client.cookies.delete("aegis_oauth")
    response = await client.get(CALLBACK_URL, params={"code": "abc", "state": state})
    assert response.headers["location"].endswith("error=google_failed")


@pytest.mark.parametrize(
    "evil_next",
    ["//evil.example", "https://evil.example", "/\\evil.example", "javascript:alert(1)", "/a\nb"],
)
async def test_open_redirect_is_blocked(app: FastAPI, client: ApiClient, evil_next: str) -> None:
    use_fake(app, FakeGoogle(identity()))
    state = await start(client, evil_next)
    response = await client.get(CALLBACK_URL, params={"code": "abc", "state": state})
    assert response.headers["location"] == f"{ORIGIN}/orgs"


async def test_safe_next_path_is_kept(app: FastAPI, client: ApiClient) -> None:
    use_fake(app, FakeGoogle(identity()))
    state = await start(client, "/orgs/123/projects")
    response = await client.get(CALLBACK_URL, params={"code": "abc", "state": state})
    assert response.headers["location"] == f"{ORIGIN}/orgs/123/projects"


async def test_unverified_google_email_is_refused(app: FastAPI, client: ApiClient) -> None:
    use_fake(app, FakeGoogle(identity(verified=False)))
    state = await start(client)
    response = await client.get(CALLBACK_URL, params={"code": "abc", "state": state})
    assert response.headers["location"].endswith("error=google_email_unverified")


async def test_linking_removes_unverified_password_and_sessions(
    app: FastAPI, client: ApiClient, client_factory: type[ApiClient]
) -> None:
    """Pre-account takeover: someone signed up with the victim's email before the victim did."""
    attacker = await sign_up_unverified(client, "victim@example.com")
    assert (await attacker.client.get(ME)).status_code == 200

    async with client_factory() as victim:
        await victim.get("/api/v1/auth/csrf")
        use_fake(app, FakeGoogle(identity("victim@example.com")))
        state = await start(victim)
        await victim.get(CALLBACK_URL, params={"code": "abc", "state": state})
        me = (await victim.get(ME)).json()["user"]
        assert me["id"] == attacker.id
        assert me["googleLinked"] is True
        assert me["hasPassword"] is False

    assert (await attacker.client.get(ME)).status_code == 401  # attacker's session ended
    login = await attacker.client.post(
        "/api/v1/auth/login", json={"email": "victim@example.com", "password": PASSWORD}
    )
    assert login.status_code == 401  # and their password no longer works


async def test_existing_google_user_signs_in_again(app: FastAPI, client: ApiClient) -> None:
    use_fake(app, FakeGoogle(identity()))
    first_state = await start(client)
    await client.get(CALLBACK_URL, params={"code": "a", "state": first_state})
    first_id = (await client.get(ME)).json()["user"]["id"]
    await client.post("/api/v1/auth/logout")

    await client.get("/api/v1/auth/csrf")
    second_state = await start(client)
    await client.get(CALLBACK_URL, params={"code": "b", "state": second_state})
    assert (await client.get(ME)).json()["user"]["id"] == first_id


async def test_google_disabled_returns_404(app: FastAPI, client: ApiClient) -> None:
    app.dependency_overrides[get_google_provider] = lambda: None
    assert (await client.get(LOGIN_URL)).status_code == 404


def test_id_token_nonce_must_match() -> None:
    claims = {"sub": "1", "email": "a@example.com", "email_verified": True, "nonce": "n1"}
    assert identity_from_claims(claims, "n1").email_verified is True
    with pytest.raises(UnauthorizedError):
        identity_from_claims(claims, "different")
    with pytest.raises(UnauthorizedError):
        identity_from_claims({**claims, "nonce": None}, "n1")


def test_id_token_rejects_non_https_picture() -> None:
    claims = {
        "sub": "1",
        "email": "a@example.com",
        "email_verified": True,
        "nonce": "n",
        "picture": "javascript:alert(1)",
    }
    assert identity_from_claims(claims, "n").picture is None


def test_id_token_picture_must_be_on_google_host() -> None:
    base = {"sub": "1", "email": "a@example.com", "email_verified": True, "nonce": "n"}
    for evil in [
        "https://evil.example/x.png",
        "https://googleusercontent.com.evil.example/x",
        "https://user@lh3.googleusercontent.com/x",
        "http://lh3.googleusercontent.com/x",
    ]:
        assert identity_from_claims({**base, "picture": evil}, "n").picture is None
    ok = "https://lh5.googleusercontent.com/a/photo"
    assert identity_from_claims({**base, "picture": ok}, "n").picture == ok
