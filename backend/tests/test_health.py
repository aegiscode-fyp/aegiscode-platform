"""Health checks (backend plan B0): liveness, and readiness that follows MongoDB."""

from typing import Any

import pytest
from fastapi import FastAPI

from app.db import mongo
from tests.conftest import ApiClient


async def test_live_and_ready_when_mongo_answers(client: ApiClient) -> None:
    assert (await client.get("/api/v1/health")).json() == {"status": "ok"}
    ready = await client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json() == {"status": "ready"}
    assert ready.headers["cache-control"] == "no-store"
    assert (await client.get("/healthz")).status_code == 200  # Docker's old probe still works


async def test_not_ready_when_mongo_is_down(
    app: FastAPI, client: ApiClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    class DeadDatabase:
        async def command(self, *_: Any) -> None:
            raise ConnectionError("mongodb://secret-host:27017 refused")

    monkeypatch.setattr(mongo, "get_database", lambda: DeadDatabase())
    response = await client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}
    assert "secret-host" not in response.text  # no hosts or errors leak to the caller
