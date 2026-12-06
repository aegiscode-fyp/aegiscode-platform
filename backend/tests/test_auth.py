import base64
import json
from collections.abc import Callable
from typing import Any

import jwt
import pytest
from fastapi import FastAPI
from starlette.responses import Response

from app.core.config import Settings
from app.core.cookies import SessionCookies
from tests.conftest import ORIGIN, PASSWORD, ApiClient, make_settings, sign_up, signup_code

SIGNUP = "/api/v1/auth/signup"
LOGIN = "/api/v1/auth/login"
ME = "/api/v1/auth/me"
REFRESH = "/api/v1/auth/refresh"
LOGOUT = "/api/v1/auth/logout"


def set_cookie_headers(response: Any) -> dict[str, str]:
    headers = response.headers.get_list("set-cookie")
    return {h.split("=", 1)[0]: h for h in headers}


# ------------------------------------------------------------------ sign up
async def test_signup_creates_user_and_sets_secure_cookies(app: FastAPI, client: ApiClient) -> None:
    started = await client.post(
        SIGNUP, json={"name": "Tayyab", "email": "Tayyab@Example.com", "password": PASSWORD}
    )
    assert started.status_code == 202
    assert "aegis_access" not in started.headers.get("set-cookie", "")  # not signed in yet
    response = await client.post(
        SIGNUP + "/verify",
        json={"email": "tayyab@example.com", "code": signup_code(app, "tayyab@example.com")},
    )
    assert response.status_code == 201
    user = response.json()["user"]
    assert user["emailVerified"] is True
    assert user["email"] == "tayyab@example.com"  # normalised
    assert user["hasPassword"] is True
    assert "passwordHash" not in user
    assert "password_hash" not in user

    cookies = set_cookie_headers(response)
    access, refresh = cookies["aegis_access"], cookies["aegis_refresh"]
    assert "HttpOnly" in access
    assert "SameSite=lax" in access
    assert "Path=/" in access
    assert "HttpOnly" in refresh
    assert "SameSite=strict" in refresh
    assert "Path=/api/v1/auth" in refresh  # refresh token never sent to other endpoints
    assert "HttpOnly" not in cookies["aegis_csrf"]  # must be readable by the frontend


async def test_signup_duplicate_email_conflicts(client: ApiClient) -> None:
    await sign_up(client, "dup@example.com")
    again = await client.post(
        SIGNUP, json={"name": "X", "email": "DUP@example.com", "password": PASSWORD}
    )
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "email_taken"


async def test_signup_rejects_short_password_without_echoing_it(client: ApiClient) -> None:
    response = await client.post(
        SIGNUP, json={"name": "X", "email": "a@example.com", "password": "short-pw"}
    )
    assert response.status_code == 422
    assert "short-pw" not in response.text


@pytest.mark.parametrize(
    "body",
    [
        {"name": "X", "email": {"$ne": None}, "password": PASSWORD},
        {"name": {"$gt": ""}, "email": "a@example.com", "password": PASSWORD},
        {"name": "X", "email": "a@example.com", "password": PASSWORD, "role": "admin"},
        {"name": "X", "email": "a@example.com", "password": PASSWORD, "$where": "1"},
    ],
)
async def test_signup_rejects_operator_injection_and_unknown_fields(
    client: ApiClient, body: dict[str, Any]
) -> None:
    assert (await client.post(SIGNUP, json=body)).status_code == 422


# ------------------------------------------------------------------ log in
async def test_login_and_me(client: ApiClient, client_factory: Callable[[], ApiClient]) -> None:
    await sign_up(client, "login@example.com")
    async with client_factory() as fresh:
        await fresh.get("/api/v1/auth/csrf")
        assert (await fresh.get(ME)).status_code == 401
        response = await fresh.post(
            LOGIN, json={"email": "LOGIN@example.com", "password": PASSWORD}
        )
        assert response.status_code == 200
        me = await fresh.get(ME)
        assert me.status_code == 200
        assert me.json()["user"]["email"] == "login@example.com"


async def test_login_failures_are_indistinguishable(client: ApiClient) -> None:
    await sign_up(client, "real@example.com")
    wrong_password = await client.post(
        LOGIN, json={"email": "real@example.com", "password": "nope"}
    )
    unknown_user = await client.post(LOGIN, json={"email": "ghost@example.com", "password": "nope"})
    assert wrong_password.status_code == unknown_user.status_code == 401
    assert wrong_password.json() == unknown_user.json()


async def test_login_operator_injection_is_rejected(client: ApiClient) -> None:
    await sign_up(client, "victim@example.com")
    response = await client.post(
        LOGIN, json={"email": "victim@example.com", "password": {"$ne": 1}}
    )
    assert response.status_code == 422


async def test_login_is_rate_limited_per_email(client: ApiClient) -> None:
    await sign_up(client, "brute@example.com")
    statuses = [
        (await client.post(LOGIN, json={"email": "brute@example.com", "password": "x"})).status_code
        for _ in range(10)
    ]
    assert statuses[-1] == 429
    blocked = await client.post(LOGIN, json={"email": "brute@example.com", "password": PASSWORD})
    assert blocked.status_code == 429  # even the right password waits out the lockout
    assert int(blocked.headers["retry-after"]) > 0


# ------------------------------------------------------------------ CSRF
async def test_write_without_csrf_token_is_blocked(client: ApiClient) -> None:
    response = await client.post(
        LOGIN, json={"email": "a@example.com", "password": "x"}, extensions={"no_csrf": True}
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_token"


async def test_write_with_wrong_csrf_token_is_blocked(client: ApiClient) -> None:
    response = await client.post(
        LOGIN, json={"email": "a@example.com", "password": "x"}, headers={"X-CSRF-Token": "forged"}
    )
    assert response.status_code == 403


@pytest.mark.parametrize(
    "headers",
    [{"Origin": "https://evil.example"}, {"Origin": "null"}, {"Referer": "https://evil.example/x"}],
)
async def test_cross_site_writes_are_blocked(client: ApiClient, headers: dict[str, str]) -> None:
    client.headers.pop("Origin", None)
    response = await client.post(
        LOGIN, json={"email": "a@example.com", "password": "x"}, headers=headers
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_origin"


async def test_write_without_origin_or_referer_is_blocked(client: ApiClient) -> None:
    client.headers.pop("Origin", None)
    response = await client.post(LOGIN, json={"email": "a@example.com", "password": "x"})
    assert response.status_code == 403


async def test_referer_from_own_origin_is_accepted(client: ApiClient) -> None:
    client.headers.pop("Origin", None)
    response = await client.post(
        LOGIN,
        json={"email": "a@example.com", "password": "x"},
        headers={"Referer": f"{ORIGIN}/login"},
    )
    assert response.status_code == 401  # passed CSRF, failed credentials


# ------------------------------------------------------------------ tokens and sessions
async def test_tampered_or_foreign_tokens_are_rejected(client: ApiClient) -> None:
    await sign_up(client, "tokens@example.com")
    good = client.cookies.get("aegis_access")
    assert good is not None
    header, payload, _ = good.split(".")

    claims = json.loads(base64.urlsafe_b64decode(payload + "=="))
    none_header = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=").decode()
    alg_none = f"{none_header}.{payload}."
    foreign = jwt.encode(claims, "another-secret-that-is-long-enough-123456", algorithm="HS256")
    flipped = f"{header}.{payload}.{'A' * 43}"

    for token in (alg_none, foreign, flipped, "garbage"):
        client.cookies.set("aegis_access", token)
        assert (await client.get(ME)).status_code == 401, token


async def test_refresh_rotates_tokens(client: ApiClient) -> None:
    await sign_up(client, "rotate@example.com")
    old_refresh = client.cookies.get("aegis_refresh", path="/api/v1/auth")
    response = await client.post(REFRESH)
    assert response.status_code == 200
    assert client.cookies.get("aegis_refresh", path="/api/v1/auth") != old_refresh
    assert (await client.get(ME)).status_code == 200


async def test_refresh_token_reuse_revokes_every_session(
    client: ApiClient, client_factory: Callable[[], ApiClient]
) -> None:
    await sign_up(client, "reuse@example.com")
    stolen = client.cookies.get("aegis_refresh", path="/api/v1/auth")
    assert (await client.post(REFRESH)).status_code == 200  # legitimate rotation

    async with client_factory() as attacker:
        await attacker.get("/api/v1/auth/csrf")
        attacker.cookies.set("aegis_refresh", stolen or "", path="/api/v1/auth")
        replay = await attacker.post(REFRESH)
        assert replay.status_code == 401

    # The legitimate user's session was revoked as well (theft was detected).
    assert (await client.get(ME)).status_code == 401
    assert (await client.post(REFRESH)).status_code == 401


async def test_logout_revokes_the_session_server_side(client: ApiClient) -> None:
    await sign_up(client, "bye@example.com")
    access = client.cookies.get("aegis_access")
    assert (await client.post(LOGOUT)).status_code == 204
    client.cookies.set("aegis_access", access or "")  # replay the old cookie
    assert (await client.get(ME)).status_code == 401


async def test_password_change_signs_out_other_sessions(
    client: ApiClient, client_factory: Callable[[], ApiClient]
) -> None:
    await sign_up(client, "pw@example.com")
    async with client_factory() as other:
        await other.get("/api/v1/auth/csrf")
        await other.post(LOGIN, json={"email": "pw@example.com", "password": PASSWORD})
        assert (await other.get(ME)).status_code == 200

        missing = await client.post("/api/v1/auth/password", json={"newPassword": "n" * 16})
        assert missing.status_code == 422
        wrong = await client.post(
            "/api/v1/auth/password", json={"currentPassword": "wrong", "newPassword": "n" * 16}
        )
        assert wrong.status_code == 422
        assert wrong.json()["error"]["code"] == "wrong_password"
        ok = await client.post(
            "/api/v1/auth/password", json={"currentPassword": PASSWORD, "newPassword": "n" * 16}
        )
        assert ok.status_code == 204

        assert (await other.get(ME)).status_code == 401  # other device signed out
        assert (await client.get(ME)).status_code == 200  # this device stays signed in


async def test_update_profile(client: ApiClient) -> None:
    await sign_up(client, "profile@example.com")
    response = await client.patch(ME, json={"name": "  New Name  "})
    assert response.status_code == 200
    assert response.json()["user"]["name"] == "New Name"


# ------------------------------------------------------------------ headers and cookies
async def test_security_headers_present(client: ApiClient) -> None:
    response = await client.get("/api/v1/auth/providers")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
    assert response.headers["cache-control"] == "no-store"


def test_production_cookies_use_secure_prefixes() -> None:
    settings: Settings = make_settings(app_env="production")
    cookies = SessionCookies(settings)
    response = Response()
    cookies.set_session(response, access_token="a", refresh_token="r", csrf_token="c")
    headers = response.headers.getlist("set-cookie")
    by_name = {h.split("=", 1)[0]: h for h in headers}
    assert set(by_name) == {
        "__Host-aegis_access",
        "__Secure-aegis_refresh",
        "__Host-aegis_csrf",
        "__Host-aegis_session",
    }
    for header in headers:
        assert "Secure" in header
    assert "HttpOnly" in by_name["__Host-aegis_access"]
    assert "Domain" not in by_name["__Host-aegis_access"]


def test_weak_jwt_secret_is_refused() -> None:
    with pytest.raises(ValueError, match="JWT_SECRET"):
        make_settings(jwt_secret="too-short")
    with pytest.raises(ValueError, match="placeholder"):
        make_settings(app_env="production", jwt_secret="changeme-" * 5)


async def test_oversized_body_is_rejected(client: ApiClient) -> None:
    response = await client.post(
        SIGNUP,
        content=b'{"name":"' + b"x" * 300_000 + b'"}',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 413
