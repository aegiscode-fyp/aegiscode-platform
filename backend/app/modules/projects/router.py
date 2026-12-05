from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.api.access import OrgAdmin, OrgMember, ProjectAdmin, ProjectMember
from app.modules.api_keys.repository import ApiKeyRepository
from app.modules.projects.repository import ProjectRepository
from app.modules.projects.schemas import (
    ProjectCreateIn,
    ProjectDeleteIn,
    ProjectOut,
    ProjectUpdateIn,
)
from app.modules.projects.service import ProjectService

router = APIRouter(tags=["projects"])


def get_project_service() -> ProjectService:
    return ProjectService(ProjectRepository(), ApiKeyRepository())


Service = Annotated[ProjectService, Depends(get_project_service)]


@router.post(
    "/orgs/{org_id}/projects", response_model=ProjectOut, status_code=status.HTTP_201_CREATED
)
async def create_project(body: ProjectCreateIn, ctx: OrgAdmin, service: Service) -> ProjectOut:
    return await service.create(ctx, body)


@router.get("/orgs/{org_id}/projects", response_model=list[ProjectOut])
async def list_projects(ctx: OrgMember, service: Service) -> list[ProjectOut]:
    return await service.list_for_org(ctx)


@router.get("/projects/{project_id}", response_model=ProjectOut)
async def get_project(ctx: ProjectMember, service: Service) -> ProjectOut:
    return await service.describe(ctx)


@router.patch("/projects/{project_id}", response_model=ProjectOut)
async def update_project(body: ProjectUpdateIn, ctx: ProjectAdmin, service: Service) -> ProjectOut:
    return await service.update(ctx, body)


@router.delete("/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(body: ProjectDeleteIn, ctx: ProjectAdmin, service: Service) -> Response:
    """Delete the project and all its data. The body repeats the project's name."""
    await service.delete(ctx, body)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
