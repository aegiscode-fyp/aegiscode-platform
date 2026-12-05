from datetime import datetime, timedelta

from beanie import PydanticObjectId
from pymongo import ReturnDocument

from app.core.security import generate_token, sha256_hex
from app.modules.auth.models import EmailToken, EmailTokenPurpose, Session
from app.shared.time import utcnow

_PREVIOUS_HASH_HISTORY = 10


class SessionRepository:
    async def create(self, session: Session) -> Session:
        await session.insert()
        return session

    async def get(self, session_id: PydanticObjectId) -> Session | None:
        return await Session.get(session_id)

    async def get_by_refresh_hash(self, token_hash: str) -> Session | None:
        return await Session.find_one(Session.refresh_token_hash == token_hash)

    async def get_by_previous_hash(self, token_hash: str) -> Session | None:
        return await Session.find_one({"previous_token_hashes": token_hash})

    async def rotate(
        self, session: Session, old_hash: str, new_hash: str, expires_at: datetime
    ) -> bool:
        """Atomically swap the refresh token. False if another request rotated it first."""
        now = utcnow()
        result = await Session.get_pymongo_collection().find_one_and_update(
            {"_id": session.id, "refresh_token_hash": old_hash, "revoked_at": None},
            {
                "$set": {
                    "refresh_token_hash": new_hash,
                    "rotated_at": now,
                    "expires_at": expires_at,
                },
                "$push": {
                    "previous_token_hashes": {
                        "$each": [old_hash],
                        "$slice": -_PREVIOUS_HASH_HISTORY,
                    }
                },
            },
            return_document=ReturnDocument.AFTER,
        )
        return result is not None

    async def revoke(self, session_id: PydanticObjectId, reason: str) -> None:
        await Session.get_pymongo_collection().update_one(
            {"_id": session_id, "revoked_at": None},
            {"$set": {"revoked_at": utcnow(), "revoke_reason": reason}},
        )

    async def revoke_all_for_user(
        self,
        user_id: PydanticObjectId,
        reason: str,
        *,
        except_session: PydanticObjectId | None = None,
    ) -> int:
        query: dict[str, object] = {"user_id": user_id, "revoked_at": None}
        if except_session is not None:
            query["_id"] = {"$ne": except_session}
        result = await Session.get_pymongo_collection().update_many(
            query, {"$set": {"revoked_at": utcnow(), "revoke_reason": reason}}
        )
        return result.modified_count


class EmailTokenRepository:
    async def issue(
        self, user_id: PydanticObjectId, purpose: EmailTokenPurpose, email: str, ttl: timedelta
    ) -> str:
        """Create a new link token and return it. Earlier links of the same kind stop working."""
        await self.delete_for_user(user_id, purpose)
        token = generate_token()
        await EmailToken(
            user_id=user_id,
            purpose=purpose,
            token_hash=sha256_hex(token),
            email=email,
            expires_at=utcnow() + ttl,
        ).insert()
        return token

    async def consume(self, token: str, purpose: EmailTokenPurpose) -> EmailToken | None:
        """Atomically take a valid token out of the database, so a link works exactly once."""
        document = await EmailToken.get_pymongo_collection().find_one_and_delete(
            {
                "token_hash": sha256_hex(token),
                "purpose": purpose.value,
                # The TTL index deletes expired tokens only about once a minute.
                "expires_at": {"$gt": utcnow()},
            }
        )
        return EmailToken.model_validate(document) if document else None

    async def delete_for_user(
        self, user_id: PydanticObjectId, purpose: EmailTokenPurpose | None = None
    ) -> None:
        query: dict[str, object] = {"user_id": user_id}
        if purpose is not None:
            query["purpose"] = purpose.value
        await EmailToken.get_pymongo_collection().delete_many(query)
