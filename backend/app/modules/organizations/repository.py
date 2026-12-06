from beanie import PydanticObjectId
from beanie.operators import In
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import ConflictError
from app.modules.organizations.models import Membership, Organization, org_name_key
from app.shared.enums import Role


def _name_taken(name: str) -> ConflictError:
    return ConflictError(
        f"An organization named \u201c{name}\u201d already exists. Choose another name.",
        code="org_name_taken",
    )


class OrganizationRepository:
    async def get(self, org_id: PydanticObjectId) -> Organization | None:
        return await Organization.get(org_id)

    async def get_many(self, org_ids: list[PydanticObjectId]) -> list[Organization]:
        return await Organization.find(In(Organization.id, org_ids)).to_list()

    async def create(self, org: Organization) -> Organization:
        org.name_key = org_name_key(org.name)
        try:
            await org.insert()
        except DuplicateKeyError:
            raise _name_taken(org.name) from None
        return org

    async def delete(self, org_id: PydanticObjectId) -> None:
        await Organization.get_pymongo_collection().delete_one({"_id": org_id})

    async def save(self, org: Organization) -> Organization:
        org.name_key = org_name_key(org.name)
        try:
            await org.save()
        except DuplicateKeyError:
            raise _name_taken(org.name) from None
        return org


class MembershipRepository:
    async def get(self, org_id: PydanticObjectId, user_id: PydanticObjectId) -> Membership | None:
        return await Membership.find_one(Membership.org_id == org_id, Membership.user_id == user_id)

    async def list_for_user(self, user_id: PydanticObjectId) -> list[Membership]:
        return await Membership.find(Membership.user_id == user_id).sort("-created_at").to_list()

    async def list_for_org(self, org_id: PydanticObjectId) -> list[Membership]:
        return await Membership.find(Membership.org_id == org_id).sort("created_at").to_list()

    async def delete_for_org(self, org_id: PydanticObjectId) -> int:
        result = await Membership.get_pymongo_collection().delete_many({"org_id": org_id})
        return result.deleted_count

    async def count_for_org(self, org_id: PydanticObjectId) -> int:
        return await Membership.find(Membership.org_id == org_id).count()

    async def member_ids(
        self, org_id: PydanticObjectId, user_ids: list[PydanticObjectId]
    ) -> set[PydanticObjectId]:
        """Which of these users belong to the organization."""
        found = await Membership.find(
            Membership.org_id == org_id, {"user_id": {"$in": user_ids}}
        ).to_list()
        return {m.user_id for m in found}

    async def count_admins(self, org_id: PydanticObjectId) -> int:
        return await Membership.find(
            Membership.org_id == org_id, Membership.role == Role.ADMIN
        ).count()

    async def create(self, membership: Membership) -> Membership:
        try:
            await membership.insert()
        except DuplicateKeyError as exc:
            raise ConflictError(
                "This person is already a member of the organization.", code="already_member"
            ) from exc
        return membership

    async def set_role(self, membership: Membership, role: Role) -> Membership:
        membership.role = role
        await membership.save()
        return membership

    async def delete(self, membership: Membership) -> None:
        await membership.delete()
