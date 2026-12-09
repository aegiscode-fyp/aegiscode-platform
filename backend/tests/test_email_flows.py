"""Email verification, password reset and the emails themselves."""

import re
from collections.abc import Callable
from datetime import timedelta

import pytest
from fastapi import FastAPI

from app.modules.auth.models import EmailToken
from app.modules.email.mailer import OutgoingEmail
from app.modules.users.models import User
from app.shared.time import utcnow
from tests.conftest import (
    ORIGIN,
    PASSWORD,
    ApiClient,
    make_settings,
    outbox,
    sign_up,
    sign_up_unverified,
)

NEW_PASSWORD = "another-long-passphrase-42"
_TOKEN_RE = re.compile(r"#token=([A-Za-z0-9_-]+)")


def last_email(app: FastAPI, kind: str) -> OutgoingEmail:
    emails = [e for e in outbox(app) if e.kind == kind]
    assert emails, f"no {kind} email was sent"
    email: OutgoingEmail = emails[-1]
    return email


def token_from(email: OutgoingEmail) -> str:
    match = _TOKEN_RE.search(email.text)
    assert match, email.text
    return match.group(1)


async def user_by_email(email: str) -> User:
    user = await User.find_one(User.email == email)
    assert user is not None
    return user


# ------------------------------------------------------------------ verification
async def test_signup_sends_a_verification_link_that_verifies_once(
    app: FastAPI, client: ApiClient, client_factory: Callable[[], ApiClient]
) -> None:
    await sign_up_unverified(client, "ali@example.com")
    email = last_email(app, "verify_email")
    assert email.to == "ali@example.com"
    assert f"{ORIGIN}/verify-email#token=" in email.text  # fragment: never sent to a server
    assert (await client.get("/api/v1/auth/me")).json()["user"]["emailVerified"] is False

    # The link may be opened in another browser that is not signed in.
    async with client_factory() as guest:
        await guest.get("/api/v1/auth/csrf")
        response = await guest.post("/api/v1/auth/email/verify", json={"token": token_from(email)})
        assert response.status_code == 200, response.text
        assert response.json()["user"]["emailVerified"] is True
        # Opening the link proves the inbox, not the password: it must not sign anyone in.
        set_cookies = " ".join(response.headers.get_list("set-cookie"))
        assert "aegis_access" not in set_cookies
        assert "aegis_refresh" not in set_cookies
        assert (await guest.get("/api/v1/auth/me")).status_code == 401

        again = await guest.post("/api/v1/auth/email/verify", json={"token": token_from(email)})
        assert again.status_code == 422
        assert again.json()["error"]["code"] == "invalid_link"

    assert (await client.get("/api/v1/auth/me")).json()["user"]["emailVerified"] is True


async def test_resend_replaces_the_old_link_and_is_rate_limited(
    app: FastAPI, client: ApiClient
) -> None:
    await sign_up_unverified(client, "wahab@example.com")
    first = token_from(last_email(app, "verify_email"))

    response = await client.post("/api/v1/auth/email/resend")
    assert response.status_code == 202
    second = token_from(last_email(app, "verify_email"))
    assert second != first

    old = await client.post("/api/v1/auth/email/verify", json={"token": first})
    assert old.status_code == 422  # only the newest link works
    assert (
        await client.post("/api/v1/auth/email/verify", json={"token": second})
    ).status_code == 200

    # Already verified: nothing is sent.
    sent = len(outbox(app))
    assert (await client.post("/api/v1/auth/email/resend")).status_code == 202
    assert len(outbox(app)) == sent


async def test_resend_limit(client: ApiClient) -> None:
    await sign_up_unverified(client, "spam@example.com")
    codes = [(await client.post("/api/v1/auth/email/resend")).status_code for _ in range(5)]
    assert codes[:3] == [202, 202, 202]
    assert codes[-1] == 429


async def test_resend_requires_a_session(client: ApiClient) -> None:
    assert (await client.post("/api/v1/auth/email/resend")).status_code == 401


async def test_link_token_shapes_are_validated(client: ApiClient) -> None:
    for token in ["", "short", "a" * 200, "x" * 30 + "$", {"$ne": None}]:
        response = await client.post("/api/v1/auth/email/verify", json={"token": token})
        assert response.status_code == 422, token
    unknown = await client.post("/api/v1/auth/email/verify", json={"token": "A" * 43})
    assert unknown.json()["error"]["code"] == "invalid_link"


async def test_expired_verification_link_is_rejected(app: FastAPI, client: ApiClient) -> None:
    await sign_up_unverified(client, "late@example.com")
    token = token_from(last_email(app, "verify_email"))
    await EmailToken.get_pymongo_collection().update_many(
        {}, {"$set": {"expires_at": utcnow() - timedelta(seconds=1)}}
    )
    response = await client.post("/api/v1/auth/email/verify", json={"token": token})
    assert response.status_code == 422


async def test_link_is_void_once_the_account_address_changes(
    app: FastAPI, client: ApiClient
) -> None:
    await sign_up_unverified(client, "old@example.com")
    token = token_from(last_email(app, "verify_email"))
    user = await user_by_email("old@example.com")
    user.email = "new@example.com"
    await user.save()
    assert (
        await client.post("/api/v1/auth/email/verify", json={"token": token})
    ).status_code == 422


# ------------------------------------------------------------------ password reset
async def test_forgot_password_does_not_reveal_whether_an_account_exists(
    app: FastAPI, client: ApiClient, client_factory: Callable[[], ApiClient]
) -> None:
    async with client_factory() as owner:
        await sign_up(owner, "known@example.com")
    outbox(app).clear()

    known = await client.post("/api/v1/auth/password/forgot", json={"email": "known@example.com"})
    unknown = await client.post(
        "/api/v1/auth/password/forgot", json={"email": "nobody@example.com"}
    )
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert [e.to for e in outbox(app)] == ["known@example.com"]
    assert "/reset-password#token=" in outbox(app)[0].text


async def test_forgot_password_is_rate_limited_per_address(client: ApiClient) -> None:
    codes = [
        (
            await client.post("/api/v1/auth/password/forgot", json={"email": "x@example.com"})
        ).status_code
        for _ in range(5)
    ]
    assert codes[:3] == [202, 202, 202]
    assert codes[-1] == 429


async def test_reset_password_changes_it_signs_everyone_out_and_works_once(
    app: FastAPI, client_factory: Callable[[], ApiClient]
) -> None:
    async with client_factory() as signed_in, client_factory() as guest:
        await sign_up(signed_in, "reset@example.com")
        await guest.get("/api/v1/auth/csrf")
        await guest.post("/api/v1/auth/password/forgot", json={"email": "reset@example.com"})
        token = token_from(last_email(app, "password_reset"))

        response = await guest.post(
            "/api/v1/auth/password/reset", json={"token": token, "newPassword": NEW_PASSWORD}
        )
        assert response.status_code == 204, response.text

        # Every session of the account ended, and the owner was told by email.
        assert (await signed_in.get("/api/v1/auth/me")).status_code == 401
        assert last_email(app, "password_changed").to == "reset@example.com"
        user = await user_by_email("reset@example.com")
        assert user.email_verified  # the link proved who owns the inbox

        old = await guest.post(
            "/api/v1/auth/login", json={"email": "reset@example.com", "password": PASSWORD}
        )
        assert old.status_code == 401
        new = await guest.post(
            "/api/v1/auth/login", json={"email": "reset@example.com", "password": NEW_PASSWORD}
        )
        assert new.status_code == 200

        reused = await guest.post(
            "/api/v1/auth/password/reset", json={"token": token, "newPassword": NEW_PASSWORD}
        )
        assert reused.status_code == 422


async def test_reset_rejects_weak_password_and_verification_tokens(
    app: FastAPI, client: ApiClient
) -> None:
    await sign_up_unverified(client, "weak@example.com")
    verify_token = token_from(last_email(app, "verify_email"))
    await client.post("/api/v1/auth/password/forgot", json={"email": "weak@example.com"})
    reset_token = token_from(last_email(app, "password_reset"))

    short = await client.post(
        "/api/v1/auth/password/reset", json={"token": reset_token, "newPassword": "short"}
    )
    assert short.status_code == 422
    wrong_kind = await client.post(
        "/api/v1/auth/password/reset", json={"token": verify_token, "newPassword": NEW_PASSWORD}
    )
    assert wrong_kind.json()["error"]["code"] == "invalid_link"
    # The weak attempt did not burn the link.
    ok = await client.post(
        "/api/v1/auth/password/reset", json={"token": reset_token, "newPassword": NEW_PASSWORD}
    )
    assert ok.status_code == 204


async def test_reset_takes_back_an_account_registered_by_someone_else(
    app: FastAPI, client_factory: Callable[[], ApiClient]
) -> None:
    """Pre-account takeover: an attacker signs up first with the victim's address."""
    async with client_factory() as attacker, client_factory() as victim:
        await sign_up_unverified(attacker, "victim@example.com")
        await victim.get("/api/v1/auth/csrf")
        await victim.post("/api/v1/auth/password/forgot", json={"email": "victim@example.com"})
        token = token_from(last_email(app, "password_reset"))
        response = await victim.post(
            "/api/v1/auth/password/reset", json={"token": token, "newPassword": NEW_PASSWORD}
        )
        assert response.status_code == 204
        assert (await attacker.get("/api/v1/auth/me")).status_code == 401
        relogin = await attacker.post(
            "/api/v1/auth/login", json={"email": "victim@example.com", "password": PASSWORD}
        )
        assert relogin.status_code == 401


async def test_password_change_sends_a_notice(app: FastAPI, client: ApiClient) -> None:
    await sign_up(client, "notice@example.com")
    response = await client.post(
        "/api/v1/auth/password",
        json={"currentPassword": PASSWORD, "newPassword": NEW_PASSWORD},
    )
    assert response.status_code == 204
    assert last_email(app, "password_changed").to == "notice@example.com"


# ------------------------------------------------------------------ the emails
async def test_links_use_the_configured_origin_not_the_host_header(
    app: FastAPI, client: ApiClient
) -> None:
    await sign_up(client, "host@example.com")
    outbox(app).clear()
    await client.post(
        "/api/v1/auth/password/forgot",
        json={"email": "host@example.com"},
        headers={"Host": "evil.example", "X-Forwarded-Host": "evil.example"},
    )
    email = last_email(app, "password_reset")
    assert "evil.example" not in email.text + email.html
    assert f"{ORIGIN}/reset-password#token=" in email.html


async def test_user_supplied_names_are_escaped_in_html(app: FastAPI, client: ApiClient) -> None:
    await client.get("/api/v1/auth/csrf")
    response = await client.post(
        "/api/v1/auth/signup",
        json={
            "name": '<img src=x onerror="alert(1)">',
            "email": "xss@example.com",
            "password": PASSWORD,
        },
    )
    assert response.status_code == 202
    email = last_email(app, "signup_code")
    # The only image is the platform's own logo; the name never appears as markup.
    assert "<img src=x" not in email.html
    assert 'onerror="alert(1)"' not in email.html
    assert email.html.count("<img") == 1
    assert "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;" in email.html


async def test_providers_report_email_support(client: ApiClient) -> None:
    assert (await client.get("/api/v1/auth/providers")).json()["email"] is True


async def test_without_smtp_nothing_is_sent_and_resend_says_so(
    app: FastAPI, client: ApiClient
) -> None:
    original = app.state.settings
    app.state.settings = original.model_copy(update={"mail_backend": "smtp", "smtp_host": ""})
    try:
        assert (await client.get("/api/v1/auth/providers")).json()["email"] is False
        await sign_up(client, "nosmtp@example.com")
        resend = await client.post("/api/v1/auth/email/resend")
        assert resend.json()["error"]["code"] == "email_disabled"
        forgot = await client.post(
            "/api/v1/auth/password/forgot", json={"email": "nosmtp@example.com"}
        )
        assert forgot.status_code == 202
        assert outbox(app) == []
    finally:
        app.state.settings = original


async def test_reset_signs_out_only_the_reset_account(
    app: FastAPI, client_factory: Callable[[], ApiClient]
) -> None:
    async with client_factory() as other, client_factory() as owner:
        await sign_up(other, "other@example.com")  # this browser belongs to someone else
        await sign_up(owner, "owner@example.com")
        await other.post("/api/v1/auth/password/forgot", json={"email": "owner@example.com"})
        token = token_from(last_email(app, "password_reset"))

        foreign = await other.post(
            "/api/v1/auth/password/reset", json={"token": token, "newPassword": NEW_PASSWORD}
        )
        assert foreign.status_code == 204
        assert "aegis_access" not in " ".join(foreign.headers.get_list("set-cookie"))
        assert (await other.get("/api/v1/auth/me")).status_code == 200  # still signed in

        await owner.post("/api/v1/auth/password/forgot", json={"email": "owner@example.com"})
        token = token_from(last_email(app, "password_reset"))
        own = await owner.post(
            "/api/v1/auth/password/reset", json={"token": token, "newPassword": NEW_PASSWORD + "!"}
        )
        assert own.status_code == 204
        assert 'aegis_access=""' in " ".join(own.headers.get_list("set-cookie")) or any(
            c.startswith("aegis_access=") and "Max-Age=0" in c
            for c in own.headers.get_list("set-cookie")
        )


def test_production_refuses_unencrypted_smtp_and_bad_sender() -> None:
    with pytest.raises(ValueError, match="SMTP_SECURITY=none"):
        make_settings(
            app_env="production",
            mail_backend="smtp",
            smtp_host="smtp.example.com",
            smtp_security="none",
        )
    with pytest.raises(ValueError, match="MAIL_FROM"):
        make_settings(mail_from="AegisCode <no-reply@example.com>\r\nBcc: everyone@example.com")
    ok = make_settings(
        app_env="production",
        mail_backend="smtp",
        smtp_host="smtp.example.com",
        smtp_security="starttls",
    )
    assert ok.email_enabled


async def test_email_logo_comes_from_configured_origin_not_host(
    app: FastAPI, client: ApiClient
) -> None:
    await client.get("/api/v1/auth/csrf")
    response = await client.post(
        "/api/v1/auth/signup",
        json={"name": "Logo Check", "email": "logo@example.com", "password": PASSWORD},
        headers={"Host": "evil.example", "X-Forwarded-Host": "evil.example"},
    )
    assert response.status_code == 202
    html = last_email(app, "signup_code").html
    origin = app.state.settings.frontend_origin
    assert f'src="{origin}/brand/email-logo.png"' in html
    assert "evil.example" not in html
