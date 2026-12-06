"""Sign-up with a one-time code: no account exists until the person proves the inbox is theirs.

Flow (email + password only; Google and GitHub already prove the address):
1. POST /auth/signup stores a *pending* sign-up (name, Argon2 hash of the password, hash of a
   6-digit code) and emails the code. Nothing is created in `users` yet.
2. POST /auth/signup/verify with the code creates the account (verified) and signs in.

Security rules:
* The code is random (secrets), valid for 10 minutes, stored only as an HMAC keyed with the
  server secret, and compared in constant time.
* 5 wrong tries end the pending sign-up; each try is counted atomically before comparing, so
  parallel guesses cannot exceed the limit. A new code (resend) needs 60 s and at most 5 sends.
* The plain password is never stored; signing up again replaces the pending sign-up.
"""

import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta

from beanie import Document
from pydantic import Field
from pymongo import IndexModel, ReturnDocument

from app.core.config import Settings
from app.core.exceptions import (
    RateLimitedError,
    ServiceUnavailableError,
    UnprocessableError,
)
from app.core.security import hash_password
from app.modules.email import templates
from app.modules.email.mailer import Mailer
from app.modules.users.models import User
from app.modules.users.repository import UserRepository
from app.shared.time import utcnow

logger = logging.getLogger("aegiscode.auth")

CODE_TTL = timedelta(minutes=10)
MAX_ATTEMPTS = 5
MAX_SENDS = 5
RESEND_AFTER = timedelta(seconds=60)
WRONG_CODE = "That code is not right. Check the email and try again."
EXPIRED = "This code has expired or was used too many times. Sign up again to get a new one."


class PendingSignup(Document):
    email: str  # lower-cased
    name: str
    password_hash: str
    code_hash: str
    attempts: int = 0
    sends: int = 1
    last_sent_at: datetime = Field(default_factory=utcnow)
    expires_at: datetime

    class Settings:
        name = "pending_signups"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel("email", unique=True, name="email_unique"),
            IndexModel("expires_at", expireAfterSeconds=0, name="expires_at_ttl"),
        ]


def new_code() -> str:
    return f"{secrets.randbelow(10**6):06d}"


class SignupCodeService:
    def __init__(self, settings: Settings, users: UserRepository, mailer: Mailer) -> None:
        self.settings = settings
        self.users = users
        self.mailer = mailer

    def _hash(self, email: str, code: str) -> str:
        key = self.settings.jwt_secret.get_secret_value().encode()
        return hmac.new(key, f"signup:{email}:{code}".encode(), hashlib.sha256).hexdigest()

    async def start(self, *, name: str, email: str, password: str) -> None:
        """Store the pending sign-up and email its code. The caller checked the address is free."""
        email = email.lower()
        code = new_code()
        now = utcnow()
        await PendingSignup.get_pymongo_collection().find_one_and_update(
            {"email": email},
            {
                "$set": {
                    "name": name,
                    "password_hash": hash_password(password),
                    "code_hash": self._hash(email, code),
                    "attempts": 0,
                    "sends": 1,
                    "last_sent_at": now,
                    "expires_at": now + CODE_TTL,
                }
            },
            upsert=True,
        )
        await self._send(email, name, code)

    async def resend(self, email: str) -> None:
        email = email.lower()
        now = utcnow()
        code = new_code()
        pending = await PendingSignup.get_pymongo_collection().find_one_and_update(
            {
                "email": email,
                "expires_at": {"$gt": now},
                "sends": {"$lt": MAX_SENDS},
                "last_sent_at": {"$lte": now - RESEND_AFTER},
            },
            {
                "$set": {
                    "code_hash": self._hash(email, code),
                    "attempts": 0,
                    "last_sent_at": now,
                    "expires_at": now + CODE_TTL,
                },
                "$inc": {"sends": 1},
            },
            return_document=ReturnDocument.AFTER,
        )
        if pending is None:
            existing = await PendingSignup.find_one(PendingSignup.email == email)
            if existing is None or existing.expires_at <= now:
                raise UnprocessableError(EXPIRED, code="signup_expired")
            if existing.sends >= MAX_SENDS:
                raise RateLimitedError(3600, "Too many codes sent. Sign up again later.")
            wait = int((existing.last_sent_at + RESEND_AFTER - now).total_seconds()) + 1
            raise RateLimitedError(wait, f"Wait {wait} seconds before asking for a new code.")
        await self._send(email, pending["name"], code)

    async def verify(self, email: str, code: str) -> User:
        """Check the code; on success create the verified account and return it."""
        email = email.lower()
        now = utcnow()
        collection = PendingSignup.get_pymongo_collection()
        # Count the try first (atomically), then compare: parallel guesses share the limit.
        pending = await collection.find_one_and_update(
            {"email": email, "expires_at": {"$gt": now}, "attempts": {"$lt": MAX_ATTEMPTS}},
            {"$inc": {"attempts": 1}},
            return_document=ReturnDocument.AFTER,
        )
        if pending is None:
            raise UnprocessableError(EXPIRED, code="signup_expired")
        if not hmac.compare_digest(pending["code_hash"], self._hash(email, code.strip())):
            left = MAX_ATTEMPTS - pending["attempts"]
            if left <= 0:
                await collection.delete_one({"_id": pending["_id"]})
                raise UnprocessableError(EXPIRED, code="signup_expired")
            plural = "try" if left == 1 else "tries"
            raise UnprocessableError(f"{WRONG_CODE} {left} {plural} left.", code="invalid_code")
        # Only one request can claim this pending sign-up.
        claimed = await collection.delete_one(
            {"_id": pending["_id"], "code_hash": pending["code_hash"]}
        )
        if claimed.deleted_count != 1:
            raise UnprocessableError(EXPIRED, code="signup_expired")
        user = await self.users.create(
            User(
                email=email,
                name=pending["name"],
                password_hash=pending["password_hash"],
                password_changed_at=now,
                email_verified=True,  # the code proved the inbox is theirs
            )
        )
        logger.info("user signed up (email code): %s", user.id)
        return user

    async def _send(self, email: str, name: str, code: str) -> None:
        minutes = int(CODE_TTL.total_seconds() // 60)
        message = templates.signup_code(
            self.settings, to=email, name=name, code=code, ttl_minutes=minutes
        )
        try:
            await self.mailer.send(message)
        except Exception as exc:
            # Sent while the person waits, so they learn at once if it failed. Never logs the
            # code, the address or the server reply.
            logger.error("sign-up code not sent: %s", type(exc).__name__)
            raise ServiceUnavailableError(
                "We could not send the code just now. Try again in a minute.",
                code="email_send_failed",
            ) from None
        logger.info("email sent (signup_code)")
