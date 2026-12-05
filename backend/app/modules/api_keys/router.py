from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.api.access import ProjectAdmin, ProjectMember
from app.modules.api_keys.repository import ApiKeyRepository
from app.modules.api_keys.schemas import ApiKeyCreatedOut, ApiKeyStatusOut
from app.modules.api_keys.service import ApiKeyService
from app.modules.projects.repository import ProjectRepository

router = APIRouter(prefix="/projects/{project_id}/api-key", tags=["api keys"])


def get_api_key_service() -> ApiKeyService:
    return ApiKeyService(ApiKeyRepository(), ProjectRepository())


Service = Annotated[ApiKeyService, Depends(get_api_key_service)]


@router.get("", response_model=ApiKeyStatusOut)
async def get_api_key_status(ctx: ProjectMember, service: Service) -> ApiKeyStatusOut:
    return await service.status(ctx)


@router.post("", response_model=ApiKeyCreatedOut, status_code=status.HTTP_201_CREATED)
async def generate_api_key(ctx: ProjectAdmin, service: Service) -> ApiKeyCreatedOut:
    return await service.generate(ctx)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(ctx: ProjectAdmin, service: Service) -> Response:
    await service.revoke(ctx)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
