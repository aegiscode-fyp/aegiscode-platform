from typing import Annotated

from fastapi import Depends, Request

from app.core.config import Settings, settings_from_request
from app.core.cookies import SessionCookies
from app.core.request_context import bind
from app.modules.auth.email_flows import AccountEmailService
from app.modules.auth.github import GitHubOAuthClient
from app.modules.auth.google import GoogleOAuthClient
from app.modules.auth.oauth import OAuthProvider, OAuthProviderName
from app.modules.auth.repository import EmailTokenRepository, SessionRepository
from app.modules.auth.service import AuthenticatedUser, AuthService, ClientContext
from app.modules.email.mailer import Mailer, get_mailer
from app.modules.users.models import User
from app.modules.users.repository import UserRepository

SettingsDep = Annotated[Settings, Depends(settings_from_request)]


def get_session_cookies(settings: SettingsDep) -> SessionCookies:
    return SessionCookies(settings)


def get_auth_service(settings: SettingsDep) -> AuthService:
    return AuthService(settings, UserRepository(), SessionRepository())


def get_account_email_service(
    settings: SettingsDep, mailer: Annotated[Mailer, Depends(get_mailer)]
) -> AccountEmailService:
    return AccountEmailService(
        settings, UserRepository(), SessionRepository(), EmailTokenRepository(), mailer
    )


def get_google_provider(settings: SettingsDep) -> OAuthProvider | None:
    return GoogleOAuthClient(settings) if settings.google_enabled else None


def get_github_provider(settings: SettingsDep) -> OAuthProvider | None:
    return GitHubOAuthClient(settings) if settings.github_enabled else None


CookiesDep = Annotated[SessionCookies, Depends(get_session_cookies)]
AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]
AccountEmailDep = Annotated[AccountEmailService, Depends(get_account_email_service)]
GoogleProviderDep = Annotated[OAuthProvider | None, Depends(get_google_provider)]
GitHubProviderDep = Annotated[OAuthProvider | None, Depends(get_github_provider)]


def get_oauth_providers(
    google: GoogleProviderDep, github: GitHubProviderDep
) -> dict[OAuthProviderName, OAuthProvider | None]:
    return {"google": google, "github": github}


OAuthProvidersDep = Annotated[
    dict[OAuthProviderName, OAuthProvider | None], Depends(get_oauth_providers)
]


async def get_current_auth(
    request: Request, service: AuthServiceDep, cookies: CookiesDep
) -> AuthenticatedUser:
    return await service.authenticate(request.cookies.get(cookies.names.access))


CurrentAuth = Annotated[AuthenticatedUser, Depends(get_current_auth)]


async def get_current_user(auth: CurrentAuth) -> User:
    bind(user_id=auth.user.id)
    return auth.user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_client_context(request: Request) -> ClientContext:
    return ClientContext(
        ip=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )


ClientContextDep = Annotated[ClientContext, Depends(get_client_context)]
