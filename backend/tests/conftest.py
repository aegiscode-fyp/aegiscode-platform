"""Test harness: the real app against a real (throwaway) MongoDB database.

Requires MongoDB from docker compose (`docker compose up -d mongo`) and MONGO_URI in the
environment or ../.env. Tests use the "<db>_test" database and wipe it before every test.
"""

import os
import secrets
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from typing import Any

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI

from app.core.config import Settings
from app.db import mongo
from app.main import create_app
from app.modules.email.mailer import MemoryMailer

ORIGIN = "http://localhost:3000"
PASSWORD = "correct-horse-battery-staple"


def make_settings(**overrides: Any) -> Settings:
    base = Settings()  # type: ignore[call-arg]  # reads MONGO_URI etc. from env / ../.env
    values: dict[str, Any] = {
        "app_env": "test",
        "mongo_uri": base.mongo_uri,
        "mongo_db": f"{os.environ.get('MONGO_DB', base.mongo_db)}_test",
        "jwt_secret": secrets.token_urlsafe(48),
        "frontend_origin": ORIGIN,
        "refresh_reuse_grace_seconds": 0,
        "google_client_id": "test-client-id.apps.googleusercontent.com",
        "google_client_secret": "test-google-secret",
        "mail_backend": "memory",
        # Never inherit the developer's SMTP or GitHub settings from ../.env.
        "smtp_host": "",
        "github_client_id": "",
        "github_client_secret": "",
        "smtp_security": "starttls",
        "mail_from": "AegisCode <no-reply@aegiscode.test>",
    }
    values.update(overrides)
    return Settings(**values)


@pytest.fixture(scope="session")
def settings() -> Settings:
    return make_settings()


@pytest.fixture(scope="session")
async def app(settings: Settings) -> AsyncIterator[FastAPI]:
    application = create_app(settings)
    async with LifespanManager(application):
        yield application


@pytest.fixture(autouse=True)
async def clean_database(app: FastAPI) -> AsyncIterator[None]:
    database = mongo.get_database()
    for name in await database.list_collection_names():
        await database[name].delete_many({})  # keep the indexes, drop the data
    outbox(app).clear()
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def outbox(app: FastAPI) -> list[Any]:
    """Emails "sent" by the app under test (the memory mailer keeps them)."""
    mailer = app.state.mailer
    assert isinstance(mailer, MemoryMailer)
    return mailer.outbox


class ApiClient(httpx.AsyncClient):
    """Behaves like the real frontend: echoes the CSRF cookie in the X-CSRF-Token header.

    Pass ``extensions={"no_csrf": True}`` to send a write request without the header.
    """

    async def send(self, request: httpx.Request, **kwargs: Any) -> httpx.Response:  # type: ignore[override]
        if (
            request.method in {"POST", "PUT", "PATCH", "DELETE"}
            and "x-csrf-token" not in request.headers
            and request.extensions.get("no_csrf") is not True
        ):
            token = self.cookies.get("aegis_csrf")
            if token:
                request.headers["X-CSRF-Token"] = token
        return await super().send(request, **kwargs)


@pytest.fixture
def client_factory(app: FastAPI) -> Callable[[], ApiClient]:
    def factory() -> ApiClient:
        return ApiClient(
            transport=httpx.ASGITransport(app=app, client=("203.0.113.10", 51000)),
            base_url="http://testserver",
            headers={"Origin": ORIGIN},
        )

    return factory


@pytest.fixture
async def client(client_factory: Callable[[], ApiClient]) -> AsyncIterator[ApiClient]:
    async with client_factory() as c:
        await c.get("/api/v1/auth/csrf")
        yield c


@dataclass
class SignedInUser:
    client: ApiClient
    id: str
    email: str


async def sign_up(client: ApiClient, email: str, name: str = "Test User") -> SignedInUser:
    if not client.cookies.get("aegis_csrf"):
        await client.get("/api/v1/auth/csrf")
    response = await client.post(
        "/api/v1/auth/signup", json={"name": name, "email": email, "password": PASSWORD}
    )
    assert response.status_code == 201, response.text
    return SignedInUser(client=client, id=response.json()["user"]["id"], email=email)


@pytest.fixture
async def make_user(
    client_factory: Callable[[], ApiClient],
) -> AsyncIterator[Callable[[str], Any]]:
    clients: list[ApiClient] = []

    async def factory(email: str) -> SignedInUser:
        c = client_factory()
        clients.append(c)
        return await sign_up(c, email)

    yield factory
    for c in clients:
        await c.aclose()


@pytest.fixture
def scanner(app: FastAPI) -> Callable[[str], httpx.AsyncClient]:
    """A non-browser client like the CLI/GitHub Action: no cookies, no Origin, bearer key."""

    def factory(key: str) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
            headers={"Authorization": f"Bearer {key}"},
        )

    return factory
