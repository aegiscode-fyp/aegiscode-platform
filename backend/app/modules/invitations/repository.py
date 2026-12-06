from beanie import PydanticObjectId
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import ConflictError
from app.core.security import sha256_hex
from app.modules.invitations.models import Invitation
from app.shared.time import utcnow


class InvitationRepository:
    async def replace(self, invitation: Invitation) -> Invitation:
        """Store the invitation, replacing an open one for the same address (a "resend")."""
        await Invitation.get_pymongo_collection().delete_many(
            {"org_id": invitation.org_id, "email": invitation.email}
        )
        try:
            await invitation.insert()
        except DuplicateKeyError as exc:  # two admins invited the same address at once
            raise ConflictError(
                "This address was just invited. Refresh the page.", code="invitation_conflict"
            ) from exc
        return invitation

    async def list_for_org(self, org_id: PydanticObjectId) -> list[Invitation]:
        return (
            await Invitation.find(Invitation.org_id == org_id, Invitation.expires_at > utcnow())
            .sort(-Invitation.created_at)  # type: ignore[operator]
            .to_list()
        )

    async def count_for_org(self, org_id: PydanticObjectId) -> int:
        return await Invitation.find(
            Invitation.org_id == org_id, Invitation.expires_at > utcnow()
        ).count()

    async def get(
        self, invitation_id: PydanticObjectId, org_id: PydanticObjectId
    ) -> Invitation | None:
        # Always scoped to the organization: an id from another tenant finds nothing.
        return await Invitation.find_one(
            Invitation.id == invitation_id, Invitation.org_id == org_id
        )

    async def list_for_email(self, email: str) -> list[Invitation]:
        return (
            await Invitation.find(Invitation.email == email, Invitation.expires_at > utcnow())
            .sort(-Invitation.created_at)  # type: ignore[operator]
            .to_list()
        )

    async def get_for_email(self, invitation_id: PydanticObjectId, email: str) -> Invitation | None:
        # Scoped to the signed-in person's address: someone else's invitation finds nothing.
        return await Invitation.find_one(
            Invitation.id == invitation_id,
            Invitation.email == email,
            Invitation.expires_at > utcnow(),
        )

    async def find_valid(self, token: str) -> Invitation | None:
        return await Invitation.find_one(
            Invitation.token_hash == sha256_hex(token), Invitation.expires_at > utcnow()
        )

    async def consume(self, invitation: Invitation) -> bool:
        """Atomically delete the invitation; False if someone else used or revoked it first."""
        result = await Invitation.get_pymongo_collection().find_one_and_delete(
            {"_id": invitation.id, "token_hash": invitation.token_hash}
        )
        return result is not None

    async def delete(self, invitation: Invitation) -> None:
        await invitation.delete()

    async def delete_for_org(self, org_id: PydanticObjectId) -> None:
        await Invitation.get_pymongo_collection().delete_many({"org_id": org_id})
