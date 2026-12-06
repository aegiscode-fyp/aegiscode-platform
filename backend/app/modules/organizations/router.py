from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Response, status

from app.api.access import OrgAdmin, OrgMember
from app.modules.auth.dependencies import CurrentUser
from app.modules.organizations.repository import MembershipRepository, OrganizationRepository
from app.modules.organizations.schemas import (
    MemberAddIn,
    MemberOut,
    MemberRoleIn,
    OrganizationCreateIn,
    OrganizationDeleteIn,
    OrganizationOut,
    OrganizationUpdateIn,
)
from app.modules.organizations.service import OrganizationService
from app.modules.projects.repository import ProjectRepository
from app.modules.users.repository import UserRepository

router = APIRouter(prefix="/orgs", tags=["organizations"])


def get_org_service() -> OrganizationService:
    return OrganizationService(
        OrganizationRepository(), MembershipRepository(), UserRepository(), ProjectRepository()
    )


Service = Annotated[OrganizationService, Depends(get_org_service)]


@router.post("", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
async def create_organization(
    body: OrganizationCreateIn, user: CurrentUser, service: Service
) -> OrganizationOut:
    return await service.create(user, body.name)


@router.get("", response_model=list[OrganizationOut])
async def list_my_organizations(user: CurrentUser, service: Service) -> list[OrganizationOut]:
    return await service.list_for_user(user)


@router.get("/{org_id}", response_model=OrganizationOut)
async def get_organization(ctx: OrgMember, service: Service) -> OrganizationOut:
    return await service.describe(ctx)


@router.patch("/{org_id}", response_model=OrganizationOut)
async def rename_organization(
    body: OrganizationUpdateIn, ctx: OrgAdmin, service: Service
) -> OrganizationOut:
    return await service.rename(ctx, body.name)


@router.delete("/{org_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_organization(
    body: OrganizationDeleteIn, ctx: OrgAdmin, service: Service
) -> Response:
    """Delete the organization and everything in it. Only its creator; cannot be undone."""
    await service.delete(ctx, body)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{org_id}/members", response_model=list[MemberOut])
async def list_members(ctx: OrgMember, service: Service) -> list[MemberOut]:
    return await service.list_members(ctx)


@router.post("/{org_id}/members", response_model=MemberOut, status_code=status.HTTP_201_CREATED)
async def add_member(body: MemberAddIn, ctx: OrgAdmin, service: Service) -> MemberOut:
    return await service.add_member(ctx, str(body.email), body.role)


@router.patch("/{org_id}/members/{user_id}", response_model=MemberOut)
async def change_member_role(
    user_id: PydanticObjectId, body: MemberRoleIn, ctx: OrgAdmin, service: Service
) -> MemberOut:
    return await service.change_role(ctx, user_id, body.role)


@router.delete("/{org_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(user_id: PydanticObjectId, ctx: OrgMember, service: Service) -> Response:
    # Members may remove themselves (leave); removing others is admin-only (checked in service).
    await service.remove_member(ctx, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
