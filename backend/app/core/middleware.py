"""Pure-ASGI security middleware (no BaseHTTPMiddleware: no body buffering, streaming-safe).

* SecurityHeadersMiddleware  - hardening headers on every response
* BodySizeLimitMiddleware    - rejects oversized bodies with 413 before they are parsed
* CsrfMiddleware             - Origin/Referer allow-list + double-submit token (cookie writes)
"""

from collections.abc import Iterable
from urllib.parse import urlsplit

from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.requests import HTTPConnection
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import Settings
from app.core.cookies import CookieNames
from app.core.exceptions import ForbiddenError, error_body
from app.core.security import constant_time_equals

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
CSRF_HEADER = "x-csrf-token"

_DOCS_PATHS = ("/docs", "/redoc", "/openapi.json")


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self.settings = settings

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        is_docs = scope["path"].startswith(_DOCS_PATHS)

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("X-Content-Type-Options", "nosniff")
                headers.setdefault("X-Frame-Options", "DENY")
                headers.setdefault("Referrer-Policy", "no-referrer")
                headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
                headers.setdefault("Cross-Origin-Resource-Policy", "same-origin")
                headers.setdefault(
                    "Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()"
                )
                if not is_docs:  # Swagger UI (development only) loads its own scripts
                    headers.setdefault(
                        "Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"
                    )
                # API responses carry private data: never cache them in browsers or proxies.
                headers.setdefault("Cache-Control", "no-store")
                if self.settings.is_production:
                    headers.setdefault(
                        "Strict-Transport-Security", "max-age=63072000; includeSubDomains"
                    )
            await send(message)

        await self.app(scope, receive, send_with_headers)


class BodySizeLimitMiddleware:
    """Limit request bodies by Content-Length *and* by counting streamed bytes (chunked uploads)."""

    def __init__(
        self, app: ASGIApp, default_limit: int, path_limits: dict[str, int] | None = None
    ) -> None:
        self.app = app
        self.default_limit = default_limit
        self.path_limits = path_limits or {}

    def _limit_for(self, path: str) -> int:
        return self.path_limits.get(path, self.default_limit)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        limit = self._limit_for(scope["path"])
        content_length = Headers(scope=scope).get("content-length")
        if content_length is not None and (
            not content_length.isdigit() or int(content_length) > limit
        ):
            await _send_error(
                scope, receive, send, 413, "payload_too_large", "The request body is too large."
            )
            return

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise HTTPException(status_code=413, detail="The request body is too large.")
            return message

        await self.app(scope, limited_receive, send)


class CsrfMiddleware:
    """Protect cookie-authenticated state changes against cross-site request forgery.

    Two independent checks for every unsafe request (POST/PUT/PATCH/DELETE) under /api:
      1. Origin (or Referer) must be one of our own origins.
      2. Double-submit token: the X-CSRF-Token header must equal the CSRF cookie.
    Exempt paths authenticate with a bearer API key instead of cookies (e.g. ingest),
    so a browser cannot be tricked into sending their credentials.
    """

    def __init__(
        self,
        app: ASGIApp,
        settings: Settings,
        cookie_names: CookieNames,
        exempt_paths: Iterable[str] = (),
    ) -> None:
        self.app = app
        self.allowed_origins = frozenset(settings.allowed_origins)
        self.cookie_names = cookie_names
        self.exempt_paths = frozenset(exempt_paths)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] not in UNSAFE_METHODS
            or not scope["path"].startswith("/api/")
            or scope["path"] in self.exempt_paths
        ):
            await self.app(scope, receive, send)
            return

        conn = HTTPConnection(scope)
        if not self._origin_allowed(conn.headers):
            await _send_error(
                scope, receive, send, 403, "csrf_origin", "Cross-site request blocked."
            )
            return

        cookie_token = conn.cookies.get(self.cookie_names.csrf, "")
        header_token = conn.headers.get(CSRF_HEADER, "")
        if (
            not cookie_token
            or not header_token
            or not constant_time_equals(cookie_token, header_token)
        ):
            await _send_error(
                scope,
                receive,
                send,
                403,
                "csrf_token",
                "Missing or invalid CSRF token. Reload the page and try again.",
            )
            return

        await self.app(scope, receive, send)

    def _origin_allowed(self, headers: Headers) -> bool:
        origin = headers.get("origin")
        if origin is None:
            referer = headers.get("referer")
            if referer is None:
                return False
            parts = urlsplit(referer)
            origin = f"{parts.scheme}://{parts.netloc}"
        return origin.rstrip("/") in self.allowed_origins


async def _send_error(
    scope: Scope, receive: Receive, send: Send, status: int, code: str, message: str
) -> None:
    response = JSONResponse(error_body(code, message), status_code=status)
    await response(scope, receive, send)


def require_csrf_header(request: HTTPConnection) -> None:
    """For a GET that must not work as a plain link (report export): the double-submit token is
    required, as for writes. A link, image or form on another site cannot set the header, so it
    cannot make a signed-in user's browser generate a report (and its record) in their name."""
    names: CookieNames = request.app.state.cookie_names
    cookie_token = request.cookies.get(names.csrf, "")
    header_token = request.headers.get(CSRF_HEADER, "")
    if not cookie_token or not header_token or not constant_time_equals(cookie_token, header_token):
        raise ForbiddenError(
            "Missing or invalid CSRF token. Reload the page and try again.", code="csrf_token"
        )
