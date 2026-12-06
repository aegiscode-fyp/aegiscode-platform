"""Organization names are unique across the platform (case and spacing ignored), like GitHub."""

from collections.abc import Awaitable, Callable

from app.db.mongo import _give_every_org_a_unique_name
from app.modules.organizations.models import Organization
from tests.conftest import SignedInUser
from tests.test_organizations import create_org

MakeUser = Callable[[str], Awaitable[SignedInUser]]


async def test_a_second_org_cannot_take_a_name(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    bob = await make_user("bob@example.com")
    await create_org(alice, "Demo Lab")
    for name in ("Demo Lab", "demo lab", "  DEMO   lab "):
        response = await bob.client.post("/api/v1/orgs", json={"name": name})
        assert response.status_code == 409, name
        assert response.json()["error"]["code"] == "org_name_taken"
        assert "already exists" in response.json()["error"]["message"]
    assert (await bob.client.post("/api/v1/orgs", json={"name": "Demo Lab Two"})).status_code == 201


async def test_rename_follows_the_same_rule(make_user: MakeUser) -> None:
    alice = await make_user("alice@example.com")
    await create_org(alice, "Taken")
    org_id = await create_org(alice, "Mine")
    url = f"/api/v1/orgs/{org_id}"
    response = await alice.client.patch(url, json={"name": "TAKEN"})
    assert response.status_code == 409
    assert (await alice.client.get(url)).json()["name"] == "Mine"
    # Changing only the capitals of your own name is fine.
    assert (await alice.client.patch(url, json={"name": "MINE"})).status_code == 200


async def test_existing_duplicates_are_numbered_oldest_first() -> None:
    from beanie import PydanticObjectId  # noqa: PLC0415

    owner = PydanticObjectId()
    # Made before names were unique: no name key yet.
    for name in ("Demo Lab", "demo lab", "Demo Lab", "Other"):
        await Organization(name=name, created_by=owner).insert()
    await _give_every_org_a_unique_name()
    names = [o.name for o in await Organization.find_all().sort("created_at").to_list()]
    assert names == ["Demo Lab", "demo lab 2", "Demo Lab 3", "Other"]
    assert await Organization.find({"name_key": None}).count() == 0
    await _give_every_org_a_unique_name()  # running again changes nothing
    assert [o.name for o in await Organization.find_all().sort("created_at").to_list()] == names
