"""Email verification and password reset (the flows that prove someone owns an address).

Security rules:
* Tokens are random (256 bits), stored only as SHA-256, single use, short-lived, and a new link
  replaces the previous one.
* "Forgot password" answers the same way, as fast, whether or not the account exists: the
  lookup and the sending happen in a background task after the response (no enumeration).
* A token is only honoured while the account still has the address it was sent to.
* A completed reset proves ownership of the inbox, so it also verifies the email, and it signs
  out every session. That is how the real owner takes back an account that someone else
  registered with their address before they did (pre-account takeover).
"""

import logging
from datetime import timedelta

from app.core.config import Settings
from app.core.exceptions import UnprocessableError
from app.core.security import hash_password
from app.modules.auth.models import EmailTokenPurpose
from app.modules.auth.repository import EmailTokenRepository, SessionRepository
from app.modules.email import templates
from app.modules.email.mailer import Mailer, deliver
from app.modules.users.models import User
from app.modules.users.repository import UserRepository
from app.shared.time import utcnow

logger = logging.getLogger("aegiscode.auth")

VERIFY_TTL = timedelta(hours=24)
RESET_TTL = timedelta(minutes=30)
INVALID_LINK = "This link is invalid or has expired. Ask for a new one."


class AccountEmailService:
    def __init__(
        self,
        settings: Settings,
        users: UserRepository,
        sessions: SessionRepository,
        tokens: EmailTokenRepository,
        mailer: Mailer,
    ) -> None:
        self.settings = settings
        self.users = users
        self.sessions = sessions
        self.tokens = tokens
        self.mailer = mailer

    # ------------------------------------------------------------ verification
    async def send_verification(self, user: User) -> None:
        if user.email_verified or not self.settings.email_enabled or user.id is None:
            return
        token = await self.tokens.issue(
            user.id, EmailTokenPurpose.VERIFY_EMAIL, user.email, VERIFY_TTL
        )
        await deliver(
            self.mailer,
            templates.verify_email(
                self.settings,
                to=user.email,
                name=user.name,
                token=token,
                ttl_hours=int(VERIFY_TTL.total_seconds() // 3600),
            ),
        )

    async def verify_email(self, token: str) -> User:
        record = await self.tokens.consume(token, EmailTokenPurpose.VERIFY_EMAIL)
        user = await self.users.get(record.user_id) if record else None
        if record is None or user is None or user.email != record.email:
            raise UnprocessableError(INVALID_LINK, code="invalid_link")
        if not user.email_verified:
            user.email_verified = True
            user = await self.users.save(user)
            logger.info("email verified: %s", user.id)
        return user

    # ------------------------------------------------------------ password reset
    async def request_password_reset(self, email: str) -> None:
        """Runs in the background: the caller has already answered the request."""
        user = await self.users.get_by_email(email)
        if user is None or user.id is None or not self.settings.email_enabled:
            return
        token = await self.tokens.issue(
            user.id, EmailTokenPurpose.RESET_PASSWORD, user.email, RESET_TTL
        )
        await deliver(
            self.mailer,
            templates.password_reset(
                self.settings,
                to=user.email,
                name=user.name,
                token=token,
                ttl_minutes=int(RESET_TTL.total_seconds() // 60),
                has_password=user.password_hash is not None,
            ),
        )

    async def reset_password(self, token: str, new_password: str) -> User:
        record = await self.tokens.consume(token, EmailTokenPurpose.RESET_PASSWORD)
        user = await self.users.get(record.user_id) if record else None
        if record is None or user is None or user.id is None or user.email != record.email:
            raise UnprocessableError(INVALID_LINK, code="invalid_link")
        user.password_hash = hash_password(new_password)
        user.password_changed_at = utcnow()
        user.email_verified = True  # the reset link proved who owns the inbox
        user = await self.users.save(user)
        assert user.id is not None  # noqa: S101
        await self.tokens.delete_for_user(user.id)  # any other outstanding link dies too
        revoked = await self.sessions.revoke_all_for_user(user.id, "password_reset")
        logger.info("password reset for %s; %d sessions revoked", user.id, revoked)
        return user

    # ------------------------------------------------------------ notices
    async def notify_password_changed(self, user: User) -> None:
        if not self.settings.email_enabled:
            return
        await deliver(
            self.mailer, templates.password_changed(self.settings, to=user.email, name=user.name)
        )
