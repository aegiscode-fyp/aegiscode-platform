"""Per-request id and log fields (plan B9 step 6).

Every request gets an id: the caller's ``X-Request-ID`` when it is a plain, short token,
otherwise a new one. It is sent back in the response header, put on every log line written
while handling the request, and shown in 500 errors so a user can quote it.

One access line per request is logged as JSON: method, route template (``/projects/{project_id}``,
so no ids or query strings), status, duration and the user or project. Bodies, cookies, tokens
and API keys are never logged.
"""

import logging
import re
import time
import uuid
from contextvars import ContextVar
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

REQUEST_ID_HEADER = "X-Request-ID"
# Polled by Docker and uptime monitors; logging every probe would drown the access log.
QUIET_PATHS = frozenset({"/healthz", "/api/v1/health", "/api/v1/health/ready"})
SCOPE_KEY = "aegiscode.request_id"
_VALID_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")

# A mutable dict per request: dependencies fill in user_id / project_id as they resolve them.
_fields: ContextVar[dict[str, Any] | None] = ContextVar("request_log_fields", default=None)

access_logger = logging.getLogger("aegiscode.access")


def log_fields() -> dict[str, Any]:
    return _fields.get() or {}


def request_id() -> str | None:
    value = log_fields().get("request_id")
    return value if isinstance(value, str) else None


def bind(**values: Any) -> None:
    """Add fields (user_id, project_id) to the current request's log lines."""
    fields = _fields.get()
    if fields is not None:
        fields.update({k: str(v) for k, v in values.items() if v is not None})


def route_template(scope: Scope) -> str:
    """The request path with each path parameter shown by name: /api/v1/projects/{project_id}.

    Built from the real path, so it includes router prefixes, and ids never reach the logs.
    Requests that matched no route are logged as "unmatched" (their path is untrusted text).
    """
    if scope.get("route") is None:
        return "unmatched"
    names = {str(v): k for k, v in (scope.get("path_params") or {}).items()}
    segments = str(scope.get("path", "")).split("/")
    return "/".join(f"{{{names[s]}}}" if s in names else s for s in segments)


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        incoming = ""
        for name, value in scope.get("headers", []):
            if name == b"x-request-id":
                incoming = value.decode("latin-1")
                break
        rid = incoming if _VALID_ID.fullmatch(incoming) else uuid.uuid4().hex
        # Also kept on the scope: Starlette's 500 handler runs outside this middleware.
        scope[SCOPE_KEY] = rid
        fields: dict[str, Any] = {"request_id": rid}
        token = _fields.set(fields)
        status = 500
        started = time.perf_counter()

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = list(message.get("headers", []))
                headers.append((REQUEST_ID_HEADER.lower().encode(), rid.encode()))
                message["headers"] = headers
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            path = route_template(scope)
            if path not in QUIET_PATHS:
                access_logger.info(
                    "%s %s %s",
                    scope["method"],
                    path,
                    status,
                    extra={
                        **fields,
                        "method": scope["method"],
                        "route": path,
                        "status": status,
                        "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                    },
                )
            _fields.reset(token)
