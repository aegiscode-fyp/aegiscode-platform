from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response, status

from app.api.access import OrgAdmin
from app.core import rate_limit as limits
from app.core.rate_limit import RateLimiter, client_ip, get_rate_limiter
from app.modules.auth.dependencies import CurrentUser, SettingsDep
from app.modules.email.mailer import Mailer, deliver, get_mailer
from app.modules.invitations.repository import InvitationRepository
from app.modules.invitations.schemas import (
    InvitationAcceptOut,
    InvitationCreateIn,
    InvitationOut,
    InvitationPreviewOut,
    InvitationTokenIn,
)
from app.modules.invitations.service import InvitationService
from app.modules.organizations.repository import MembershipRepository, OrganizationRepository
from app.modules.users.repository import UserRepository

router = APIRouter(tags=["invitations"])


def get_invitation_service(settings: SettingsDep) -> InvitationService:
    return InvitationService(
        settings,
        InvitationRepository(),
        OrganizationRepository(),
        MembershipRepository(),
        UserRepository(),
    )


Service = Annotated[InvitationService, Depends(get_invitation_service)]
LimiterDep = Annotated[RateLimiter, Depends(get_rate_limiter)]
MailerDep = Annotated[Mailer, Depends(get_mailer)]


@router.post(
    "/orgs/{org_id}/invitations",
    response_model=InvitationOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_invitation(
    body: InvitationCreateIn,
    ctx: OrgAdmin,
    service: Service,
    limiter: LimiterDep,
    mailer: MailerDep,
    background: BackgroundTasks,
) -> InvitationOut:
    await limiter.hit(limits.INVITE_PER_USER, str(ctx.user_id))
    created = await service.create(ctx, str(body.email), body.role)
    background.add_task(deliver, mailer, created.email)
    return created.invitation


@router.get("/orgs/{org_id}/invitations", response_model=list[InvitationOut])
async def list_invitations(ctx: OrgAdmin, service: Service) -> list[InvitationOut]:
    return await service.list(ctx)


@router.delete("/orgs/{org_id}/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_invitation(
    invitation_id: PydanticObjectId, ctx: OrgAdmin, service: Service
) -> Response:
    await service.revoke(ctx, invitation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/invitations/lookup", response_model=InvitationPreviewOut)
async def preview_invitation(
    body: InvitationTokenIn, request: Request, service: Service, limiter: LimiterDep
) -> InvitationPreviewOut:
    """Open to guests, so the page can say who invited them before they sign in."""
    await limiter.hit(limits.INVITE_LOOKUP_PER_IP, client_ip(request))
    return await service.preview(body.token)


@router.post("/invitations/accept", response_model=InvitationAcceptOut)
async def accept_invitation(
    body: InvitationTokenIn,
    request: Request,
    user: CurrentUser,
    service: Service,
    limiter: LimiterDep,
) -> InvitationAcceptOut:
    await limiter.hit(limits.EMAIL_LINK_PER_IP, client_ip(request))
    return await service.accept(user, body.token)
