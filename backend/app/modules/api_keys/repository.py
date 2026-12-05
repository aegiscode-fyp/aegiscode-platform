from datetime import timedelta

from beanie import PydanticObjectId
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import ConflictError
from app.modules.api_keys.models import ApiKey
from app.shared.enums import ApiKeyStatus
from app.shared.time import utcnow

_LAST_USED_RESOLUTION = timedelta(minutes=1)


class ApiKeyRepository:
    async def get_active_for_project(self, project_id: PydanticObjectId) -> ApiKey | None:
        return await ApiKey.find_one(
            ApiKey.project_id == project_id, ApiKey.status == ApiKeyStatus.ACTIVE
        )

    async def get_active_by_hash(self, key_hash: str) -> ApiKey | None:
        return await ApiKey.find_one(
            ApiKey.key_hash == key_hash, ApiKey.status == ApiKeyStatus.ACTIVE
        )

    async def projects_with_active_key(
        self, project_ids: list[PydanticObjectId]
    ) -> set[PydanticObjectId]:
        cursor = ApiKey.get_pymongo_collection().find(
            {"project_id": {"$in": project_ids}, "status": ApiKeyStatus.ACTIVE.value},
            {"project_id": 1},
        )
        return {doc["project_id"] async for doc in cursor}

    async def create(self, key: ApiKey) -> ApiKey:
        try:
            await key.insert()
        except DuplicateKeyError as exc:  # another admin generated a key at the same moment
            raise ConflictError(
                "A key was just generated for this project. Reload and try again.",
                code="api_key_conflict",
            ) from exc
        return key

    async def revoke_active_for_project(
        self, project_id: PydanticObjectId, revoked_by: PydanticObjectId
    ) -> int:
        result = await ApiKey.get_pymongo_collection().update_many(
            {"project_id": project_id, "status": ApiKeyStatus.ACTIVE.value},
            {
                "$set": {
                    "status": ApiKeyStatus.REVOKED.value,
                    "revoked_at": utcnow(),
                    "revoked_by": revoked_by,
                }
            },
        )
        return result.modified_count

    async def touch_last_used(self, key_id: PydanticObjectId) -> None:
        # At most one write per minute per key, however often it is used.
        now = utcnow()
        await ApiKey.get_pymongo_collection().update_one(
            {
                "_id": key_id,
                "$or": [
                    {"last_used_at": None},
                    {"last_used_at": {"$lt": now - _LAST_USED_RESOLUTION}},
                ],
            },
            {"$set": {"last_used_at": now}},
        )
