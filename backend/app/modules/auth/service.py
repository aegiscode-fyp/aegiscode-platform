"""Authentication use cases: sign up, log in, refresh, log out, password, Google + GitHub."""

import logging
from dataclasses import dataclass
from datetime import timedelta

from beanie import PydanticObjectId
from bson.errors import InvalidId

from app.core.config import Settings
from app.core.exceptions import ConflictError, UnauthorizedError, UnprocessableError
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_token,
    hash_password,
    sha256_hex,
    verify_password,
)
from app.modules.auth.models import Session
from app.modules.auth.oauth import OAUTH_PROVIDERS, OAuthIdentity, OAuthProviderName
from app.modules.auth.repository import SessionRepository
from app.modules.auth.schemas import SignupIn
from app.modules.users.models import User
from app.modules.users.repository import UserRepository
from app.shared.time import utcnow

logger = logging.getLogger("aegiscode.auth")

INVALID_CREDENTIALS = "Invalid email or password."  # same message for every login failure


@dataclass(frozen=True, slots=True)
class ClientContext:
    ip: str | None
    user_agent: str | None


@dataclass(frozen=True, slots=True)
class IssuedSession:
    user: User
    session_id: PydanticObjectId
    access_token: str
    refresh_token: str
    csrf_token: str


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    user: User
    session_id: PydanticObjectId


class AuthService:
    def __init__(self, settings: Settings, users: UserRepository, sessions: SessionRepository):
        self.settings = settings
        self.users = users
        self.sessions = sessions

    # ------------------------------------------------------------ sign up / log in
    async def signup(self, data: SignupIn, client: ClientContext) -> IssuedSession:
        user = await self.users.create(
            User(
                email=str(data.email),
                name=data.name,
                password_hash=hash_password(data.password),
                password_changed_at=utcnow(),
            )
        )
        logger.info("user signed up: %s", user.id)
        return await self._start_session(user, client)

    async def start_session(self, user: User, client: ClientContext) -> IssuedSession:
        return await self._start_session(user, client)

    async def login(self, email: str, password: str, client: ClientContext) -> IssuedSession:
        user = await self.users.get_by_email(email)
        # verify_password always runs Argon2, even for unknown emails (constant-ish timing).
        valid, new_hash = verify_password(password, user.password_hash if user else None)
        if user is None or not valid:
            raise UnauthorizedError(INVALID_CREDENTIALS, code="invalid_credentials")
        if new_hash is not None:  # Argon2 parameters were upgraded since this hash was made
            user.password_hash = new_hash
            await self.users.save(user)
        return await self._start_session(user, client)

    # ------------------------------------------------------------ Google
    async def login_with_oauth(
        self, provider: OAuthProviderName, identity: OAuthIdentity, client: ClientContext
    ) -> IssuedSession:
        """Sign in, or sign up, with Google or GitHub (one flow for both)."""
        user = await self._user_by_provider(provider, identity.sub)
        if user is None:
            # Matching an existing account by email, or creating one marked verified, is only
            # safe when the provider has proven the person owns that address.
            if not identity.email_verified:
                raise UnauthorizedError(
                    f"Your {_LABELS[provider]} account email is not verified.",
                    code=f"{provider}_email_unverified",
                )
            user = await self.users.get_by_email(identity.email)
            if user is not None:
                user = await self._link_by_email(provider, user, identity)
            else:
                user = User(
                    email=identity.email,
                    name=identity.name or identity.email.split("@")[0],
                    email_verified=True,
                    avatar_url=identity.picture,
                )
                _set_provider_id(user, provider, identity.sub)
                user = await self.users.create(user)
                logger.info("user signed up with %s: %s", provider, user.id)
        elif (
            identity.picture
            and user.avatar_url != identity.picture
            and (provider == "google" or user.google_sub is None)
        ):
            # The Google picture wins when both are linked, so it does not flip on every sign-in.
            user.avatar_url = identity.picture
            await self.users.save(user)
        return await self._start_session(user, client)

    async def _user_by_provider(self, provider: OAuthProviderName, sub: str) -> User | None:
        if provider == "google":
            return await self.users.get_by_google_sub(sub)
        return await self.users.get_by_github_id(sub)

    async def _link_by_email(
        self, provider: OAuthProviderName, user: User, identity: OAuthIdentity
    ) -> User:
        if _provider_id(user, provider) not in (None, identity.sub):
            raise ConflictError(
                f"This email is already linked to a different {_LABELS[provider]} account.",
                code=f"{provider}_account_mismatch",
            )
        if not user.email_verified:
            # The provider has just proven who owns this email. A password set by an earlier,
            # unverified sign-up may belong to someone else ("pre-account takeover"), so it is
            # removed and every existing session is ended. The owner can set a new password.
            user.password_hash = None
            assert user.id is not None  # noqa: S101
            await self.sessions.revoke_all_for_user(user.id, f"{provider}_link_unverified_email")
            logger.warning("unverified password removed while linking %s: %s", provider, user.id)
        _set_provider_id(user, provider, identity.sub)
        user.email_verified = True
        user.avatar_url = user.avatar_url or identity.picture
        return await self.users.save(user)

    async def link_oauth(
        self,
        provider: OAuthProviderName,
        user_id: PydanticObjectId,
        session_id: PydanticObjectId,
        identity: OAuthIdentity,
    ) -> User:
        """Link a provider account to the signed-in user (from the account page).

        The provider's email does not need to match: the user is already signed in. The session
        that started the link must still be active, so a link started before a sign-out or a
        password change cannot complete.
        """
        session = await self.sessions.get(session_id)
        if session is None or session.user_id != user_id or not session.is_active(utcnow()):
            raise UnauthorizedError(code=f"{provider}_failed")
        user = await self.users.get(user_id)
        if user is None:
            raise UnauthorizedError(code=f"{provider}_failed")
        owner = await self._user_by_provider(provider, identity.sub)
        if owner is not None and owner.id != user.id:
            raise ConflictError(
                f"This {_LABELS[provider]} account is already linked to another AegisCode user.",
                code=f"{provider}_already_linked",
            )
        if _provider_id(user, provider) not in (None, identity.sub):
            raise ConflictError(
                f"Unlink your current {_LABELS[provider]} account first.",
                code=f"{provider}_account_mismatch",
            )
        _set_provider_id(user, provider, identity.sub)
        user.avatar_url = user.avatar_url or identity.picture
        logger.info("%s linked to user %s", provider, user.id)
        return await self.users.save(user)

    async def unlink_oauth(self, provider: OAuthProviderName, user: User) -> User:
        if _provider_id(user, provider) is None:
            return user
        others = [p for p in OAUTH_PROVIDERS if p != provider and _provider_id(user, p)]
        if user.password_hash is None and not others:
            raise ConflictError(
                f"Set a password before unlinking {_LABELS[provider]}, so you can still sign in.",
                code="last_sign_in_method",
            )
        _set_provider_id(user, provider, None)
        logger.info("%s unlinked from user %s", provider, user.id)
        return await self.users.save(user)

    # ------------------------------------------------------------ sessions
    async def _start_session(self, user: User, client: ClientContext) -> IssuedSession:
        assert user.id is not None  # noqa: S101
        refresh_token = generate_token()
        session = await self.sessions.create(
            Session(
                user_id=user.id,
                refresh_token_hash=sha256_hex(refresh_token),
                expires_at=utcnow() + timedelta(seconds=self.settings.refresh_token_ttl_seconds),
                ip=client.ip,
                user_agent=(client.user_agent or "")[:256] or None,
            )
        )
        assert session.id is not None  # noqa: S101
        return self._issue(user, session.id, refresh_token)

    def _issue(self, user: User, session_id: PydanticObjectId, refresh_token: str) -> IssuedSession:
        assert user.id is not None  # noqa: S101
        return IssuedSession(
            user=user,
            session_id=session_id,
            access_token=create_access_token(
                self.settings, user_id=str(user.id), session_id=str(session_id)
            ),
            refresh_token=refresh_token,
            csrf_token=generate_token(),
        )

    async def refresh(self, refresh_token: str | None) -> IssuedSession:
        if not refresh_token or len(refresh_token) > 128:
            raise UnauthorizedError(
                "Session expired. Please sign in again.", code="session_expired"
            )
        token_hash = sha256_hex(refresh_token)
        now = utcnow()

        session = await self.sessions.get_by_refresh_hash(token_hash)
        if session is None:
            await self._handle_unknown_refresh_token(token_hash)
            raise UnauthorizedError(
                "Session expired. Please sign in again.", code="session_expired"
            )
        if not session.is_active(now):
            raise UnauthorizedError(
                "Session expired. Please sign in again.", code="session_expired"
            )

        user = await self.users.get(session.user_id)
        if user is None:
            raise UnauthorizedError(
                "Session expired. Please sign in again.", code="session_expired"
            )

        new_refresh = generate_token()
        rotated = await self.sessions.rotate(
            session,
            old_hash=token_hash,
            new_hash=sha256_hex(new_refresh),
            expires_at=now + timedelta(seconds=self.settings.refresh_token_ttl_seconds),
        )
        if not rotated:  # a parallel request rotated it a moment ago
            raise UnauthorizedError("Session was refreshed elsewhere.", code="refresh_conflict")
        assert session.id is not None  # noqa: S101
        return self._issue(user, session.id, new_refresh)

    async def _handle_unknown_refresh_token(self, token_hash: str) -> None:
        old = await self.sessions.get_by_previous_hash(token_hash)
        if old is None or old.id is None:
            return
        grace = timedelta(seconds=self.settings.refresh_reuse_grace_seconds)
        if old.rotated_at is not None and utcnow() - old.rotated_at <= grace:
            return  # two tabs refreshed at the same time: harmless
        # An already-used refresh token came back: it was most likely stolen.
        # End every session of this user so the thief's copy stops working too.
        revoked = await self.sessions.revoke_all_for_user(old.user_id, "refresh_token_reuse")
        logger.warning(
            "refresh token reuse detected for user %s; %d sessions revoked", old.user_id, revoked
        )

    async def authenticate(self, access_token: str | None) -> AuthenticatedUser:
        if not access_token or len(access_token) > 2048:
            raise UnauthorizedError()
        claims = decode_access_token(self.settings, access_token)
        if claims is None:
            raise UnauthorizedError(code="invalid_token")
        try:
            session_id = PydanticObjectId(claims.session_id)
            user_id = PydanticObjectId(claims.user_id)
        except InvalidId as exc:
            raise UnauthorizedError(code="invalid_token") from exc
        # Checking the session on every request makes logout/revocation take effect immediately.
        session = await self.sessions.get(session_id)
        if session is None or session.user_id != user_id or not session.is_active(utcnow()):
            raise UnauthorizedError(code="session_revoked")
        user = await self.users.get(user_id)
        if user is None:
            raise UnauthorizedError(code="invalid_token")
        return AuthenticatedUser(user=user, session_id=session_id)

    async def logout(self, session_id: PydanticObjectId) -> None:
        await self.sessions.revoke(session_id, "logout")

    async def session_user_id(self, refresh_token: str | None) -> PydanticObjectId | None:
        """Whose session (active or not) this browser's refresh cookie belongs to."""
        if not refresh_token or len(refresh_token) > 128:
            return None
        session = await self.sessions.get_by_refresh_hash(sha256_hex(refresh_token))
        return session.user_id if session else None

    async def logout_by_refresh_token(self, refresh_token: str | None) -> None:
        if not refresh_token or len(refresh_token) > 128:
            return
        session = await self.sessions.get_by_refresh_hash(sha256_hex(refresh_token))
        if session is not None and session.id is not None:
            await self.sessions.revoke(session.id, "logout")

    # ------------------------------------------------------------ account
    async def change_password(
        self,
        auth: AuthenticatedUser,
        current_password: str | None,
        new_password: str,
    ) -> None:
        user = auth.user
        if user.password_hash is not None:
            if current_password is None:
                raise UnprocessableError("Enter your current password.", code="current_required")
            valid, _ = verify_password(current_password, user.password_hash)
            if not valid:
                # 422, not 401: the session is valid, only the submitted value is wrong.
                raise UnprocessableError("Current password is incorrect.", code="wrong_password")
        user.password_hash = hash_password(new_password)
        user.password_changed_at = utcnow()
        await self.users.save(user)
        assert user.id is not None  # noqa: S101
        # Everyone else signed in as this user (possibly an attacker) is signed out.
        await self.sessions.revoke_all_for_user(
            user.id, "password_changed", except_session=auth.session_id
        )

    async def update_profile(self, user: User, name: str) -> User:
        user.name = name
        return await self.users.save(user)


_LABELS: dict[OAuthProviderName, str] = {"google": "Google", "github": "GitHub"}


def _provider_id(user: User, provider: OAuthProviderName) -> str | None:
    return user.google_sub if provider == "google" else user.github_id


def _set_provider_id(user: User, provider: OAuthProviderName, value: str | None) -> None:
    if provider == "google":
        user.google_sub = value
    else:
        user.github_id = value
