"""Project API keys (FR-28, NFR-05): one active key per project, write-only access to ingest."""

import logging
from dataclasses import dataclass

from app.api.access import ProjectContext
from app.core.exceptions import UnauthorizedError
from app.core.security import generate_api_key, parse_api_key
from app.modules.api_keys.models import ApiKey
from app.modules.api_keys.repository import ApiKeyRepository
from app.modules.api_keys.schemas import ApiKeyCreatedOut, ApiKeyStatusOut
from app.modules.audit.models import AuditAction
from app.modules.audit.service import record as audit
from app.modules.projects.models import Project
from app.modules.projects.repository import ProjectRepository

logger = logging.getLogger("aegiscode.api_keys")

INVALID_KEY = "Missing or invalid project API key."


@dataclass(frozen=True, slots=True)
class AuthenticatedProject:
    project: Project
    api_key: ApiKey


def display_prefix(prefix: str) -> str:
    return f"aegis_{prefix}_…"


class ApiKeyService:
    def __init__(self, keys: ApiKeyRepository, projects: ProjectRepository) -> None:
        self.keys = keys
        self.projects = projects

    async def status(self, ctx: ProjectContext) -> ApiKeyStatusOut:
        key = await self.keys.get_active_for_project(ctx.project_id)
        if key is None:
            return ApiKeyStatusOut(active=False)
        return ApiKeyStatusOut(
            active=True,
            prefix=display_prefix(key.prefix),
            created_at=key.created_at,
            last_used_at=key.last_used_at,
        )

    async def generate(self, ctx: ProjectContext) -> ApiKeyCreatedOut:
        """Create a new key; any previous key of the project stops working immediately."""
        ctx.org.require_admin()
        await self.keys.revoke_active_for_project(ctx.project_id, ctx.org.user_id)
        generated = generate_api_key()
        key = await self.keys.create(
            ApiKey(
                project_id=ctx.project_id,
                org_id=ctx.project.org_id,
                prefix=generated.prefix,
                key_hash=generated.key_hash,
                created_by=ctx.org.user_id,
            )
        )
        logger.info("api key %s generated for project %s", key.id, ctx.project_id)
        await audit(
            AuditAction.API_KEY_CREATED,
            org_id=ctx.project.org_id,
            actor_id=ctx.org.user_id,
            project_id=ctx.project_id,
            project=ctx.project.name,
            prefix=display_prefix(generated.prefix),  # the public part only, never the key
        )
        return ApiKeyCreatedOut(
            key=generated.plaintext,
            prefix=display_prefix(generated.prefix),
            created_at=key.created_at,
        )

    async def revoke(self, ctx: ProjectContext) -> None:
        ctx.org.require_admin()
        revoked = await self.keys.revoke_active_for_project(ctx.project_id, ctx.org.user_id)
        logger.info("%d api key(s) revoked for project %s", revoked, ctx.project_id)
        if revoked:
            await audit(
                AuditAction.API_KEY_REVOKED,
                org_id=ctx.project.org_id,
                actor_id=ctx.org.user_id,
                project_id=ctx.project_id,
                project=ctx.project.name,
            )

    async def authenticate(self, raw_key: str | None) -> AuthenticatedProject:
        key_hash = parse_api_key(raw_key) if raw_key else None
        if key_hash is None:
            raise UnauthorizedError(INVALID_KEY, code="invalid_api_key")
        # Lookup by SHA-256 of a 256-bit random secret: no timing side channel worth exploiting.
        key = await self.keys.get_active_by_hash(key_hash)
        project = await self.projects.get(key.project_id) if key else None
        if key is None or key.id is None or project is None:
            raise UnauthorizedError(INVALID_KEY, code="invalid_api_key")
        await self.keys.touch_last_used(key.id)
        return AuthenticatedProject(project=project, api_key=key)
