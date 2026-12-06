"""Sliding-window rate limiting stored in MongoDB, so limits hold across processes and restarts.

The sliding window is approximated from two fixed windows:
    estimate = previous_window_count * (share of previous window still in range) + current_count
Identifiers (IPs, emails, key ids) are hashed before storage.
"""

import math
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from fastapi import Request
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase

from app.core.exceptions import RateLimitedError
from app.core.security import sha256_hex
from app.db.mongo import RATE_LIMIT_COLLECTION, get_database


@dataclass(frozen=True, slots=True)
class Limit:
    scope: str
    max_requests: int
    window_seconds: int


# Central catalogue, so limits are easy to review in one place.
LOGIN_PER_IP = Limit("login:ip", 20, 300)
LOGIN_PER_EMAIL = Limit("login:email", 8, 900)
SIGNUP_PER_IP = Limit("signup:ip", 10, 3600)
SIGNUP_CODE_PER_IP = Limit("signup-code:ip", 30, 600)  # entering or resending a sign-up code
SIGNUP_CODE_PER_EMAIL = Limit("signup-code:email", 15, 600)
REFRESH_PER_IP = Limit("refresh:ip", 60, 300)
OAUTH_PER_IP = Limit("oauth:ip", 30, 300)
EXPORT_PER_USER = Limit("export:user", 20, 600)  # PDF rendering is CPU-heavy
PASSWORD_CHANGE_PER_USER = Limit("password:user", 5, 900)
ACCOUNT_DELETE_PER_USER = Limit("account-delete:user", 5, 900)  # guards the password check
FORGOT_PASSWORD_PER_IP = Limit("forgot:ip", 10, 3600)
FORGOT_PASSWORD_PER_EMAIL = Limit("forgot:email", 3, 3600)
EMAIL_LINK_PER_IP = Limit("email-link:ip", 30, 3600)  # using a verification / reset link
VERIFY_RESEND_PER_USER = Limit("verify-resend:user", 3, 3600)
INVITE_PER_USER = Limit("invite:user", 30, 3600)
INVITE_LOOKUP_PER_IP = Limit("invite-lookup:ip", 30, 300)
# Typing in the "add member" box searches as you type; this bounds account enumeration.
MEMBER_SEARCH_PER_USER = Limit("member-search:user", 120, 600)
# 300/h: AI agents (MCP) re-scan after every fix. Retries of one submission count too.
INGEST_PER_KEY = Limit("ingest:key", 300, 3600)
WRITE_PER_USER = Limit("write:user", 300, 300)


class RateLimiter:
    def __init__(self, database: AsyncDatabase[Any]) -> None:
        self.collection = database[RATE_LIMIT_COLLECTION]

    async def hit(self, limit: Limit, identifier: str) -> None:
        now = time.time()
        window = limit.window_seconds
        current_start = int(now // window) * window
        ident = sha256_hex(identifier)[:32]
        current_id = f"{limit.scope}:{ident}:{current_start}"
        previous_id = f"{limit.scope}:{ident}:{current_start - window}"

        current = await self.collection.find_one_and_update(
            {"_id": current_id},
            {
                "$inc": {"count": 1},
                # Keep the document for two windows: it is the "previous window" next time.
                "$setOnInsert": {
                    "expires_at": datetime.fromtimestamp(current_start + 2 * window, UTC)
                },
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        current_count = int(current["count"]) if current else 1
        previous = await self.collection.find_one({"_id": previous_id}, {"count": 1})
        previous_count = int(previous["count"]) if previous else 0
        elapsed_share = (now - current_start) / window
        estimate = previous_count * (1 - elapsed_share) + current_count
        if estimate > limit.max_requests:
            raise RateLimitedError(math.ceil(current_start + window - now))


def get_rate_limiter() -> RateLimiter:
    return RateLimiter(get_database())


def client_ip(request: Request) -> str:
    # request.client is the real client when uvicorn runs with --proxy-headers and a
    # restricted --forwarded-allow-ips (only our own Next.js proxy is trusted).
    return request.client.host if request.client else "unknown"
