import re
from collections.abc import Iterable
from typing import Any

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

    async def search(self, query: str, limit: int) -> list[User]:
        """Accounts whose name has a word starting with `query`, or whose email starts with it.

        A complete email address matches only that exact account; a half-typed one matches by
        prefix. The text is matched
        literally (regex characters escaped), never as an operator or pattern.
        """
        text = query.strip()
        email_prefix: dict[str, Any] = {"email": {"$regex": f"^{re.escape(text.lower())}"}}
        if "@" in text:
            user = await self.get_by_email(text)
            if user is not None:
                return [user]
            condition = email_prefix  # a half-typed address
        else:
            name_word = {"name": {"$regex": f"(^|\\s){re.escape(text)}", "$options": "i"}}
            condition = {"$or": [name_word, email_prefix]}
        return await User.find(condition).sort("name").limit(limit).to_list()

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
