"""Signing up with email + password needs the emailed 6-digit code before any account exists."""

from datetime import timedelta

from fastapi import FastAPI

from app.modules.auth.signup_codes import PendingSignup
from app.modules.users.models import User
from app.shared.time import utcnow
from tests.conftest import PASSWORD, ApiClient, outbox, signup_code

SIGNUP = "/api/v1/auth/signup"
DETAILS = {"name": "Sara Ahmed", "email": "Sara@Example.com", "password": PASSWORD}


async def start(client: ApiClient) -> None:
    response = await client.post(SIGNUP, json=DETAILS)
    assert response.status_code == 202, response.text
    body = response.json()
    assert body == {
        "status": "code_sent",
        "email": "sara@example.com",
        "expiresInSeconds": 600,
        "resendAfterSeconds": 60,
        "user": None,
    }


async def verify(client: ApiClient, code: str) -> int:
    response = await client.post(
        SIGNUP + "/verify", json={"email": "sara@example.com", "code": code}
    )
    return response.status_code


async def test_no_account_until_the_code_is_entered(app: FastAPI, client: ApiClient) -> None:
    await start(client)
    assert await User.find_all().count() == 0  # nothing created yet
    pending = await PendingSignup.find_one(PendingSignup.email == "sara@example.com")
    assert pending is not None
    code = signup_code(app, "sara@example.com")
    assert code not in pending.code_hash  # only a keyed hash is stored
    assert PASSWORD not in pending.password_hash  # and the password only as Argon2
    email = outbox(app)[-1]
    assert email.subject == f"{code} is your AegisCode verification code"
    assert code in email.html

    assert (await client.get("/api/v1/auth/me")).status_code == 401
    assert await verify(client, code) == 201
    me = (await client.get("/api/v1/auth/me")).json()["user"]
    assert (me["email"], me["name"], me["emailVerified"]) == (
        "sara@example.com",
        "Sara Ahmed",
        True,
    )
    assert await PendingSignup.find_all().count() == 0
    assert await verify(client, code) == 422  # single use
    login = await client.post(
        "/api/v1/auth/login", json={"email": DETAILS["email"], "password": PASSWORD}
    )
    assert login.status_code == 200


async def test_wrong_codes_count_down_and_then_end_the_sign_up(
    app: FastAPI, client: ApiClient
) -> None:
    await start(client)
    code = signup_code(app, "sara@example.com")
    wrong = "000000" if code != "000000" else "111111"
    first = await client.post(SIGNUP + "/verify", json={"email": "sara@example.com", "code": wrong})
    assert first.status_code == 422
    assert first.json()["error"]["code"] == "invalid_code"
    assert "4 tries left" in first.json()["error"]["message"]
    for _ in range(4):
        assert await verify(client, wrong) == 422
    # Five wrong tries: even the right code no longer works.
    assert await verify(client, code) == 422
    assert await PendingSignup.find_all().count() == 0
    assert await User.find_all().count() == 0


async def test_expired_codes_and_malformed_codes_are_refused(
    app: FastAPI, client: ApiClient
) -> None:
    await start(client)
    code = signup_code(app, "sara@example.com")
    for bad in ("12345", "1234567", "abcdef", "12 456"):
        response = await client.post(
            SIGNUP + "/verify", json={"email": "sara@example.com", "code": bad}
        )
        assert response.status_code == 422, bad
    pending = await PendingSignup.find_one(PendingSignup.email == "sara@example.com")
    assert pending is not None
    pending.expires_at = utcnow() - timedelta(seconds=1)
    await pending.save()
    expired = await client.post(
        SIGNUP + "/verify", json={"email": "sara@example.com", "code": code}
    )
    assert expired.json()["error"]["code"] == "signup_expired"


async def test_resend_waits_a_minute_and_replaces_the_code(app: FastAPI, client: ApiClient) -> None:
    await start(client)
    first = signup_code(app, "sara@example.com")
    too_soon = await client.post(SIGNUP + "/resend", json={"email": "sara@example.com"})
    assert too_soon.status_code == 429
    assert "seconds before asking for a new code" in too_soon.json()["error"]["message"]
    assert int(too_soon.headers["Retry-After"]) <= 61

    pending = await PendingSignup.find_one(PendingSignup.email == "sara@example.com")
    assert pending is not None
    pending.last_sent_at = utcnow() - timedelta(seconds=61)
    await pending.save()
    again = await client.post(SIGNUP + "/resend", json={"email": "sara@example.com"})
    assert again.status_code == 202
    second = signup_code(app, "sara@example.com")
    if second != first:
        assert await verify(client, first) == 422  # the old code stopped working
    assert await verify(client, second) == 201


async def test_resend_without_a_sign_up_and_taken_addresses(client: ApiClient) -> None:
    nothing = await client.post(SIGNUP + "/resend", json={"email": "nobody@example.com"})
    assert nothing.json()["error"]["code"] == "signup_expired"
    await start(client)
    # Someone else finishes first with the same address (e.g. with Google): the code then fails.
    await User(email="sara@example.com", name="Sara", email_verified=True).insert()
    taken = await client.post(SIGNUP, json=DETAILS)
    assert taken.status_code == 409
    assert taken.json()["error"]["code"] == "email_taken"
