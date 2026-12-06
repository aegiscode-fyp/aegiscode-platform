"""Auth HTTP endpoints. Business rules live in AuthService; this file only maps HTTP <-> service."""

import re
import secrets
from typing import Annotated

import httpx
from beanie import PydanticObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from pymongo.errors import DuplicateKeyError

from app.core import rate_limit as limits
from app.core.exceptions import (
    AppError,
    ConflictError,
    NotFoundError,
    UnauthorizedError,
    UnprocessableError,
    error_body,
)
from app.core.rate_limit import RateLimiter, client_ip, get_rate_limiter
from app.core.security import (
    constant_time_equals,
    create_oauth_state_token,
    decode_oauth_state_token,
    generate_token,
    pkce_challenge,
)
from app.modules.auth.account_deletion import AccountDeletionService
from app.modules.auth.dependencies import (
    AccountEmailDep,
    AuthServiceDep,
    ClientContextDep,
    CookiesDep,
    CurrentAuth,
    CurrentUser,
    GitHubProviderDep,
    GoogleProviderDep,
    OAuthProvidersDep,
    SettingsDep,
)
from app.modules.auth.oauth import OAuthProvider, OAuthProviderName
from app.modules.auth.schemas import (
    AccountDeleteIn,
    AccountDeletionPlanOut,
    AuthOut,
    CsrfOut,
    ForgotPasswordIn,
    LoginIn,
    OAuthLinkOut,
    OrgRef,
    PasswordChangeIn,
    ProfileUpdateIn,
    ProvidersOut,
    ResetPasswordIn,
    SignupIn,
    SignupOut,
    SignupResendIn,
    SignupVerifyIn,
    TokenIn,
)
from app.modules.auth.service import AuthService, ClientContext, IssuedSession
from app.modules.auth.signup_codes import CODE_TTL, RESEND_AFTER, SignupCodeService
from app.modules.email import templates
from app.modules.email.mailer import Mailer, deliver, get_mailer
from app.modules.organizations.models import Organization
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import UserOut
from app.shared.schemas import MessageResponse

router = APIRouter(prefix="/auth", tags=["auth"])

LimiterDep = Annotated[RateLimiter, Depends(get_rate_limiter)]
MailerDep = Annotated[Mailer, Depends(get_mailer)]


def get_signup_codes(settings: SettingsDep, mailer: MailerDep) -> SignupCodeService:
    return SignupCodeService(settings, UserRepository(), mailer)


SignupCodesDep = Annotated[SignupCodeService, Depends(get_signup_codes)]

OAUTH_STATE_TTL_SECONDS = 600
DEFAULT_AFTER_LOGIN = "/orgs"
_CSRF_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{43}$")
# Relative in-app paths only: blocks "//evil.com", "https://evil.com", "/\evil.com", etc.
_SAFE_NEXT_RE = re.compile(r"^/(?![/\\])[A-Za-z0-9/_\-.?=&%]{0,200}$")


def safe_next_path(value: str | None) -> str:
    if value and _SAFE_NEXT_RE.fullmatch(value):
        return value
    return DEFAULT_AFTER_LOGIN


def _apply_session(response: Response, cookies: CookiesDep, issued: IssuedSession) -> None:
    cookies.set_session(
        response,
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        csrf_token=issued.csrf_token,
    )


# ---------------------------------------------------------------- CSRF + providers
@router.get("/csrf", response_model=CsrfOut)
async def get_csrf_token(request: Request, response: Response, cookies: CookiesDep) -> CsrfOut:
    """Hand out the double-submit CSRF token (reusing the current one when it is still valid)."""
    existing = request.cookies.get(cookies.names.csrf)
    token = existing if existing and _CSRF_TOKEN_RE.fullmatch(existing) else generate_token()
    cookies.set_csrf(response, token)
    return CsrfOut(csrf_token=token)


@router.get("/providers", response_model=ProvidersOut)
async def get_providers(settings: SettingsDep) -> ProvidersOut:
    return ProvidersOut(
        google=settings.google_enabled,
        github=settings.github_enabled,
        email=settings.email_enabled,
    )


# ---------------------------------------------------------------- email + password
@router.post("/signup", response_model=SignupOut, status_code=status.HTTP_202_ACCEPTED)
async def signup(
    body: SignupIn,
    request: Request,
    response: Response,
    service: AuthServiceDep,
    cookies: CookiesDep,
    client: ClientContextDep,
    limiter: LimiterDep,
    codes: SignupCodesDep,
    settings: SettingsDep,
) -> SignupOut:
    """Step 1 of signing up with email + password: email a 6-digit code. No account yet."""
    await limiter.hit(limits.SIGNUP_PER_IP, client_ip(request))
    email = str(body.email).lower()
    if await service.users.get_by_email(email) is not None:
        raise ConflictError("An account with this email already exists.", code="email_taken")
    if not settings.email_enabled:
        # No mail server configured (local development): nothing could deliver a code.
        issued = await service.signup(body, client)
        _apply_session(response, cookies, issued)
        response.status_code = status.HTTP_201_CREATED
        return SignupOut(status="signed_in", email=email, user=UserOut.from_user(issued.user))
    await codes.start(name=body.name, email=email, password=body.password)
    return SignupOut(
        status="code_sent",
        email=email,
        expires_in_seconds=int(CODE_TTL.total_seconds()),
        resend_after_seconds=int(RESEND_AFTER.total_seconds()),
    )


@router.post("/signup/verify", response_model=AuthOut, status_code=status.HTTP_201_CREATED)
async def verify_signup(
    body: SignupVerifyIn,
    request: Request,
    response: Response,
    service: AuthServiceDep,
    cookies: CookiesDep,
    client: ClientContextDep,
    limiter: LimiterDep,
    codes: SignupCodesDep,
) -> AuthOut:
    """Step 2: the emailed code creates the (verified) account and signs in."""
    email = str(body.email).lower()
    await limiter.hit(limits.SIGNUP_CODE_PER_IP, client_ip(request))
    await limiter.hit(limits.SIGNUP_CODE_PER_EMAIL, email)
    user = await codes.verify(email, body.code)
    issued = await service.start_session(user, client)
    _apply_session(response, cookies, issued)
    return AuthOut(user=UserOut.from_user(issued.user))


@router.post("/signup/resend", response_model=SignupOut, status_code=status.HTTP_202_ACCEPTED)
async def resend_signup_code(
    body: SignupResendIn, request: Request, limiter: LimiterDep, codes: SignupCodesDep
) -> SignupOut:
    email = str(body.email).lower()
    await limiter.hit(limits.SIGNUP_CODE_PER_IP, client_ip(request))
    await limiter.hit(limits.SIGNUP_CODE_PER_EMAIL, email)
    await codes.resend(email)
    return SignupOut(
        status="code_sent",
        email=email,
        expires_in_seconds=int(CODE_TTL.total_seconds()),
        resend_after_seconds=int(RESEND_AFTER.total_seconds()),
    )


@router.post("/login", response_model=AuthOut)
async def login(
    body: LoginIn,
    request: Request,
    response: Response,
    service: AuthServiceDep,
    cookies: CookiesDep,
    client: ClientContextDep,
    limiter: LimiterDep,
) -> AuthOut:
    await limiter.hit(limits.LOGIN_PER_IP, client_ip(request))
    await limiter.hit(limits.LOGIN_PER_EMAIL, str(body.email).lower())
    issued = await service.login(str(body.email), body.password, client)
    _apply_session(response, cookies, issued)
    return AuthOut(user=UserOut.from_user(issued.user))


@router.post("/refresh", response_model=AuthOut)
async def refresh(
    request: Request,
    response: Response,
    service: AuthServiceDep,
    cookies: CookiesDep,
    limiter: LimiterDep,
) -> AuthOut | Response:
    await limiter.hit(limits.REFRESH_PER_IP, client_ip(request))
    try:
        issued = await service.refresh(request.cookies.get(cookies.names.refresh))
    except UnauthorizedError as exc:
        failed = JSONResponse(error_body(exc.code, exc.message), status_code=exc.status_code)
        if exc.code != "refresh_conflict":  # a parallel tab already refreshed: keep its cookies
            cookies.clear_session(failed)
        return failed
    _apply_session(response, cookies, issued)
    return AuthOut(user=UserOut.from_user(issued.user))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, service: AuthServiceDep, cookies: CookiesDep) -> Response:
    try:
        auth = await service.authenticate(request.cookies.get(cookies.names.access))
        await service.logout(auth.session_id)
    except AppError:
        # Access token already expired: fall back to the refresh token to find the session.
        await service.logout_by_refresh_token(request.cookies.get(cookies.names.refresh))
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    cookies.clear_session(response)
    return response


# ---------------------------------------------------------------- current user
@router.get("/me", response_model=AuthOut)
async def me(user: CurrentUser) -> AuthOut:
    return AuthOut(user=UserOut.from_user(user))


@router.patch("/me", response_model=AuthOut)
async def update_me(body: ProfileUpdateIn, user: CurrentUser, service: AuthServiceDep) -> AuthOut:
    updated = await service.update_profile(user, body.name)
    return AuthOut(user=UserOut.from_user(updated))


@router.get("/me/deletion", response_model=AccountDeletionPlanOut)
async def account_deletion_plan(user: CurrentUser) -> AccountDeletionPlanOut:
    """What deleting your account would do: which organizations block it, go, or are left."""
    plan = await AccountDeletionService().plan(user)

    def refs(orgs: list[Organization]) -> list[OrgRef]:
        return [OrgRef(id=o.id, name=o.name) for o in orgs if o.id is not None]

    return AccountDeletionPlanOut(
        blocked_by=refs(plan.blocked_by),
        deletes=refs(plan.deletes),
        leaves=refs(plan.leaves),
        needs_password=user.password_hash is not None,
    )


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    body: AccountDeleteIn,
    user: CurrentUser,
    cookies: CookiesDep,
    limiter: LimiterDep,
    settings: SettingsDep,
    mailer: MailerDep,
    background: BackgroundTasks,
) -> Response:
    """Delete your account permanently. Cannot be undone."""
    await limiter.hit(limits.ACCOUNT_DELETE_PER_USER, str(user.id))
    name, email = user.name, user.email
    await AccountDeletionService().delete(
        user, confirm_email=body.confirm_email, password=body.password
    )
    if settings.email_enabled:
        background.add_task(
            deliver, mailer, templates.account_deleted(settings, to=email, name=name)
        )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    cookies.clear_session(response)
    return response


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: PasswordChangeIn,
    auth: CurrentAuth,
    service: AuthServiceDep,
    limiter: LimiterDep,
    emails: AccountEmailDep,
    background: BackgroundTasks,
) -> Response:
    await limiter.hit(limits.PASSWORD_CHANGE_PER_USER, str(auth.user.id))
    await service.change_password(auth, body.current_password, body.new_password)
    background.add_task(emails.notify_password_changed, auth.user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- email links
RESET_LINK_SENT = "If an account uses this email, we have sent it a link to choose a new password."


@router.post("/email/verify", response_model=AuthOut)
async def verify_email(
    body: TokenIn, request: Request, emails: AccountEmailDep, limiter: LimiterDep
) -> AuthOut:
    """Open to guests: the link may be opened in a browser that is not signed in."""
    await limiter.hit(limits.EMAIL_LINK_PER_IP, client_ip(request))
    user = await emails.verify_email(body.token)
    return AuthOut(user=UserOut.from_user(user))


@router.post("/email/resend", status_code=status.HTTP_202_ACCEPTED, response_model=MessageResponse)
async def resend_verification(
    user: CurrentUser, emails: AccountEmailDep, limiter: LimiterDep, background: BackgroundTasks
) -> MessageResponse:
    if user.email_verified:
        return MessageResponse(message="Your email is already verified.")
    if not emails.settings.email_enabled:
        raise UnprocessableError(
            "Email sending is not set up on this server.", code="email_disabled"
        )
    await limiter.hit(limits.VERIFY_RESEND_PER_USER, str(user.id))
    background.add_task(emails.send_verification, user)
    return MessageResponse(message="We have sent you a new verification link.")


@router.post(
    "/password/forgot", status_code=status.HTTP_202_ACCEPTED, response_model=MessageResponse
)
async def forgot_password(
    body: ForgotPasswordIn,
    request: Request,
    emails: AccountEmailDep,
    limiter: LimiterDep,
    background: BackgroundTasks,
) -> MessageResponse:
    await limiter.hit(limits.FORGOT_PASSWORD_PER_IP, client_ip(request))
    await limiter.hit(limits.FORGOT_PASSWORD_PER_EMAIL, str(body.email).lower())
    # Same answer, same timing, account or not: the work happens after the response is sent.
    background.add_task(emails.request_password_reset, str(body.email))
    return MessageResponse(message=RESET_LINK_SENT)


@router.post("/password/reset", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(
    body: ResetPasswordIn,
    request: Request,
    emails: AccountEmailDep,
    service: AuthServiceDep,
    cookies: CookiesDep,
    limiter: LimiterDep,
    background: BackgroundTasks,
) -> Response:
    await limiter.hit(limits.EMAIL_LINK_PER_IP, client_ip(request))
    user = await emails.reset_password(body.token, body.new_password)
    background.add_task(emails.notify_password_changed, user)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    # Every session of that account was revoked. If this browser was signed in to it, drop its
    # now useless cookies too; a browser signed in to another account stays signed in.
    if await service.session_user_id(request.cookies.get(cookies.names.refresh)) == user.id:
        cookies.clear_session(response)
    return response


# ---------------------------------------------------------------- Google + GitHub
# Sign-in:  GET /{provider}/login -> provider -> GET /{provider}/callback -> session cookies.
# Linking:  POST /{provider}/link (signed in, CSRF) returns the provider URL; the same callback
#           then attaches the account to the signed-in user instead of signing in.
# The state, PKCE verifier, nonce, mode and next path travel in a signed, HttpOnly, 10-minute
# cookie scoped to /api/v1/auth/{provider}: a callback without it (login CSRF) is refused.
def _sign_in_errors(provider: str) -> frozenset[str]:
    return frozenset(
        f"{provider}_{r}" for r in ("failed", "cancelled", "email_unverified", "account_mismatch")
    )


def _link_errors(provider: str) -> frozenset[str]:
    return frozenset(
        f"{provider}_{r}" for r in ("failed", "cancelled", "already_linked", "account_mismatch")
    )


async def _oauth_redirect(
    name: OAuthProviderName,
    provider: OAuthProvider,
    response: Response,
    cookies: CookiesDep,
    settings: SettingsDep,
    payload: dict[str, str],
) -> str:
    state, nonce, verifier = generate_token(), generate_token(), secrets.token_urlsafe(64)
    url = provider.authorization_url(
        state=state, nonce=nonce, code_challenge=pkce_challenge(verifier)
    )
    signed_state = create_oauth_state_token(
        settings,
        {"state": state, "nonce": nonce, "verifier": verifier, "provider": name, **payload},
        OAUTH_STATE_TTL_SECONDS,
    )
    cookies.set_oauth_state(response, signed_state, OAUTH_STATE_TTL_SECONDS, name)
    return url


async def _oauth_login(
    name: OAuthProviderName,
    provider: OAuthProvider | None,
    request: Request,
    cookies: CookiesDep,
    settings: SettingsDep,
    limiter: RateLimiter,
    next_path: str | None,
) -> RedirectResponse:
    if provider is None:
        raise NotFoundError(f"{_LABEL[name]} sign-in is not enabled.")
    await limiter.hit(limits.OAUTH_PER_IP, client_ip(request))
    response = RedirectResponse("/", status_code=status.HTTP_302_FOUND)
    url = await _oauth_redirect(
        name,
        provider,
        response,
        cookies,
        settings,
        {"mode": "login", "next": safe_next_path(next_path)},
    )
    response.headers["location"] = url
    return response


async def _oauth_callback(
    name: OAuthProviderName,
    provider: OAuthProvider | None,
    request: Request,
    service: AuthService,
    cookies: CookiesDep,
    settings: SettingsDep,
    client: ClientContext,
    limiter: RateLimiter,
    code: str | None,
    state: str | None,
    error: str | None,
) -> RedirectResponse:
    if provider is None:
        raise NotFoundError(f"{_LABEL[name]} sign-in is not enabled.")
    await limiter.hit(limits.OAUTH_PER_IP, client_ip(request))
    stored = decode_oauth_state_token(settings, request.cookies.get(cookies.names.oauth_state, ""))
    linking = stored is not None and stored.get("mode") == "link"

    def redirect(target: str) -> RedirectResponse:
        response = RedirectResponse(
            f"{settings.frontend_origin}{target}", status_code=status.HTTP_302_FOUND
        )
        cookies.clear_oauth_state(response, name)
        return response

    def fail(reason: str) -> RedirectResponse:
        # Only fixed codes reach the URL; the page maps them to fixed messages.
        if linking:
            return redirect(
                f"/account?error={reason if reason in _link_errors(name) else f'{name}_failed'}"
            )
        allowed = _sign_in_errors(name)
        return redirect(f"/login?error={reason if reason in allowed else f'{name}_failed'}")

    if error is not None:
        return fail(f"{name}_cancelled")
    if (
        stored is None
        or stored.get("provider") != name
        or not code
        or not state
        or not isinstance(stored.get("state"), str)
        or not constant_time_equals(stored["state"], state)
    ):
        return fail(f"{name}_failed")

    try:
        identity = await provider.exchange_code(
            code=code, code_verifier=str(stored["verifier"]), nonce=str(stored["nonce"])
        )
        if linking:
            await service.link_oauth(
                name,
                PydanticObjectId(str(stored.get("uid"))),
                PydanticObjectId(str(stored.get("sid"))),
                identity,
            )
            return redirect(f"/account?linked={name}")
        issued = await service.login_with_oauth(name, identity, client)
    except AppError as exc:
        return fail(exc.code)
    # Network trouble, a malformed answer, or two first sign-ins racing on a unique index.
    except httpx.HTTPError, ValueError, InvalidId, DuplicateKeyError:
        return fail(f"{name}_failed")

    response = redirect(safe_next_path(str(stored.get("next") or "")))
    _apply_session(response, cookies, issued)
    return response


_LABEL: dict[OAuthProviderName, str] = {"google": "Google", "github": "GitHub"}


@router.get("/google/login", include_in_schema=True)
async def google_login(
    request: Request,
    cookies: CookiesDep,
    settings: SettingsDep,
    google: GoogleProviderDep,
    limiter: LimiterDep,
    next_path: Annotated[str | None, Query(alias="next", max_length=200)] = None,
) -> RedirectResponse:
    return await _oauth_login("google", google, request, cookies, settings, limiter, next_path)


@router.get("/google/callback", include_in_schema=True)
async def google_callback(
    request: Request,
    service: AuthServiceDep,
    cookies: CookiesDep,
    settings: SettingsDep,
    google: GoogleProviderDep,
    client: ClientContextDep,
    limiter: LimiterDep,
    code: Annotated[str | None, Query(max_length=2048)] = None,
    state: Annotated[str | None, Query(max_length=256)] = None,
    error: Annotated[str | None, Query(max_length=256)] = None,
) -> RedirectResponse:
    return await _oauth_callback(
        "google", google, request, service, cookies, settings, client, limiter, code, state, error
    )


@router.get("/github/login", include_in_schema=True)
async def github_login(
    request: Request,
    cookies: CookiesDep,
    settings: SettingsDep,
    github: GitHubProviderDep,
    limiter: LimiterDep,
    next_path: Annotated[str | None, Query(alias="next", max_length=200)] = None,
) -> RedirectResponse:
    return await _oauth_login("github", github, request, cookies, settings, limiter, next_path)


@router.get("/github/callback", include_in_schema=True)
async def github_callback(
    request: Request,
    service: AuthServiceDep,
    cookies: CookiesDep,
    settings: SettingsDep,
    github: GitHubProviderDep,
    client: ClientContextDep,
    limiter: LimiterDep,
    code: Annotated[str | None, Query(max_length=2048)] = None,
    state: Annotated[str | None, Query(max_length=256)] = None,
    error: Annotated[str | None, Query(max_length=256)] = None,
) -> RedirectResponse:
    return await _oauth_callback(
        "github", github, request, service, cookies, settings, client, limiter, code, state, error
    )


@router.post("/{provider}/link", response_model=OAuthLinkOut)
async def start_oauth_link(
    provider: OAuthProviderName,
    request: Request,
    response: Response,
    auth: CurrentAuth,
    cookies: CookiesDep,
    settings: SettingsDep,
    providers: OAuthProvidersDep,
    limiter: LimiterDep,
) -> OAuthLinkOut:
    """Start linking Google or GitHub to the signed-in account. The browser then opens `url`."""
    client_impl = providers[provider]
    if client_impl is None:
        raise NotFoundError(f"{_LABEL[provider]} sign-in is not enabled.")
    await limiter.hit(limits.OAUTH_PER_IP, client_ip(request))
    url = await _oauth_redirect(
        provider,
        client_impl,
        response,
        cookies,
        settings,
        {"mode": "link", "uid": str(auth.user.id), "sid": str(auth.session_id)},
    )
    return OAuthLinkOut(url=url)


@router.post("/{provider}/unlink", response_model=UserOut)
async def unlink_oauth(
    provider: OAuthProviderName, user: CurrentUser, service: AuthServiceDep
) -> UserOut:
    """Remove a linked Google or GitHub account. Refused if it is the only way to sign in."""
    return UserOut.from_user(await service.unlink_oauth(provider, user))
