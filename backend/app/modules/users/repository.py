from collections.abc import Iterable

from beanie import PydanticObjectId
from beanie.operators import In
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import ConflictError
from app.modules.users.models import User
from app.shared.time import utcnow


class UserRepository:
    async def get(self, user_id: PydanticObjectId) -> User | None:
        return await User.get(user_id)

    async def get_by_email(self, email: str) -> User | None:
        return await User.find_one(User.email == email.lower())

    async def get_by_google_sub(self, google_sub: str) -> User | None:
        return await User.find_one(User.google_sub == google_sub)

    async def get_by_github_id(self, github_id: str) -> User | None:
        return await User.find_one(User.github_id == github_id)

    async def get_many(self, user_ids: Iterable[PydanticObjectId]) -> dict[PydanticObjectId, User]:
        users = await User.find(In(User.id, list(user_ids))).to_list()
        return {u.id: u for u in users if u.id is not None}

    async def create(self, user: User) -> User:
        user.email = user.email.lower()
        try:
            await user.insert()
        except DuplicateKeyError as exc:
            raise ConflictError(
                "An account with this email already exists.", code="email_taken"
            ) from exc
        return user

    async def save(self, user: User) -> User:
        user.updated_at = utcnow()
        await user.save()
        return user
