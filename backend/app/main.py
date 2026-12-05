"""Application factory.

Run with: uv run uvicorn app.main:create_app --factory --port 8010
(factory mode: importing this module has no side effects and needs no settings).
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.openapi import install_openapi
from app.api.v1 import INGEST_PATH, api_router
from app.core.config import Settings, get_settings
from app.core.cookies import cookie_names
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import (
    CSRF_HEADER,
    BodySizeLimitMiddleware,
    CsrfMiddleware,
    SecurityHeadersMiddleware,
)
from app.core.request_context import RequestContextMiddleware
from app.db import mongo
from app.modules.email.mailer import build_mailer
from app.modules.ingest.schemas import IngestPayload
from app.modules.reports.renderer import PdfRenderer


def create_app(settings: Settings | None = None, *, database_name: str | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level, settings.effective_log_format)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        await mongo.connect(settings, database_name)
        try:
            yield
        finally:
            app.state.pdf_renderer.close()
            await mongo.disconnect()

    docs_enabled = not settings.is_production
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )

    app.state.settings = settings
    app.state.cookie_names = cookie_names(settings)
    app.state.mailer = build_mailer(settings)
    app.state.pdf_renderer = PdfRenderer(settings.pdf_workers)
    register_exception_handlers(app)
    app.include_router(api_router)
    install_openapi(app, [IngestPayload])

    @app.get("/healthz", include_in_schema=False)
    async def healthz() -> dict[str, str]:
        return {"status": "ok"}

    # Middleware: the last one added runs first (outermost).
    app.add_middleware(
        CsrfMiddleware,
        settings=settings,
        cookie_names=cookie_names(settings),
        exempt_paths={INGEST_PATH},
    )
    app.add_middleware(
        BodySizeLimitMiddleware,
        default_limit=settings.max_request_body_bytes,
        path_limits={INGEST_PATH: settings.ingest_max_body_bytes},
    )
    # The dashboard normally reaches the API through the Next.js proxy (same origin), so CORS
    # only matters for local tools; it is restricted to our own origins anyway.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Content-Type", CSRF_HEADER],
        max_age=600,
    )
    app.add_middleware(SecurityHeadersMiddleware, settings=settings)
    app.add_middleware(RequestContextMiddleware)  # outermost: every response gets an id
    return app
