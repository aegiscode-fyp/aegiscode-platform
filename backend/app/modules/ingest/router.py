"""POST /api/v1/ingest: the one endpoint the local scanner talks to (one-way, NFR-08).

The project API key is checked *before* the body is parsed, so unauthenticated callers learn
nothing about the payload format and cannot make the server parse large bodies. A retry of a
stored submission (same submissionId) gets the first result again, marked with the header
``Idempotent-Replayed: true``.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request, Response, status
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError

from app.core import rate_limit as limits
from app.core.exceptions import UnsupportedMediaTypeError
from app.core.rate_limit import RateLimiter, get_rate_limiter
from app.core.request_context import bind
from app.modules.api_keys.repository import ApiKeyRepository
from app.modules.api_keys.service import ApiKeyService, AuthenticatedProject
from app.modules.ingest.schemas import IngestPayload, IngestResult
from app.modules.ingest.service import IngestService
from app.modules.projects.repository import ProjectRepository

router = APIRouter(tags=["ingest"])


async def get_ingest_project(
    authorization: Annotated[str | None, Header(max_length=256)] = None,
) -> AuthenticatedProject:
    scheme, _, token = (authorization or "").partition(" ")
    service = ApiKeyService(ApiKeyRepository(), ProjectRepository())
    authenticated = await service.authenticate(
        token.strip() if scheme.lower() == "bearer" else None
    )
    bind(project_id=authenticated.project.id)
    return authenticated


@router.post(
    "/ingest",
    response_model=IngestResult,
    status_code=status.HTTP_201_CREATED,
    # The body is parsed by hand (after authentication), so document it explicitly.
    # IngestPayload is registered under components/schemas in app.api.openapi.
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {"schema": {"$ref": "#/components/schemas/IngestPayload"}}
            },
        }
    },
)
async def ingest_findings(
    request: Request,
    response: Response,
    auth: Annotated[AuthenticatedProject, Depends(get_ingest_project)],
    limiter: Annotated[RateLimiter, Depends(get_rate_limiter)],
) -> IngestResult:
    await limiter.hit(limits.INGEST_PER_KEY, str(auth.api_key.id))
    if request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
        raise UnsupportedMediaTypeError("Content-Type must be application/json.")
    try:
        payload = IngestPayload.model_validate_json(await request.body())
    except ValidationError as exc:
        raise RequestValidationError(exc.errors()) from exc
    outcome = await IngestService(ProjectRepository()).ingest(auth, payload)
    if outcome.replayed:
        response.headers["Idempotent-Replayed"] = "true"
    return outcome.result
