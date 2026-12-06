"""Tenant isolation and roles, checked on EVERY route (backend plan B4/B5, NFR-06).

The route list is read from the app itself, so a new route cannot skip these checks: it fails
``test_every_route_is_classified`` until it is put in one of the groups below.

* outsider (signed in, not a member)   -> 404 on every org/project route
* viewer                               -> 2xx on every read route, 403 on every admin route
* no session                           -> 401 on every route that needs a user
* project API key (scanner)            -> rejected everywhere except /ingest
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import httpx
from fastapi import FastAPI
from fastapi.routing import APIRoute

from app.api.v1 import API_PREFIX, api_router
from tests.conftest import ApiClient, SignedInUser
from tests.test_ingest_findings import finding, payload
from tests.test_organizations import add_member, create_org, create_project, verify_email

MakeUser = Callable[[str], Awaitable[SignedInUser]]
Route = tuple[str, str]  # (method, path template)


def _walk(router: Any) -> list[APIRoute]:
    found: list[APIRoute] = []
    for route in router.routes:
        if isinstance(route, APIRoute):
            found.append(route)
        elif hasattr(route, "original_router"):  # FastAPI includes sub-routers lazily
            found += _walk(route.original_router)
    return found


ROUTES: list[Route] = sorted(
    {
        (method, API_PREFIX + r.path)
        for r in _walk(api_router)
        for method in r.methods
        if method != "HEAD"
    }
)


def p(path: str) -> str:
    return API_PREFIX + path


# No session needed (sign-in flows, health, invitation preview).
PUBLIC: set[Route] = {
    ("GET", p("/health")),
    ("GET", p("/health/ready")),
    ("GET", p("/auth/csrf")),
    ("GET", p("/auth/providers")),
    ("POST", p("/auth/signup")),
    ("POST", p("/auth/signup/verify")),
    ("POST", p("/auth/signup/resend")),
    ("POST", p("/auth/login")),
    ("POST", p("/auth/refresh")),
    ("POST", p("/auth/logout")),
    ("POST", p("/auth/email/verify")),
    ("POST", p("/auth/password/forgot")),
    ("POST", p("/auth/password/reset")),
    ("GET", p("/auth/google/login")),
    ("GET", p("/auth/google/callback")),
    ("GET", p("/auth/github/login")),
    ("GET", p("/auth/github/callback")),
    ("POST", p("/invitations/lookup")),
    ("POST", p("/invitations/decline")),
}
# Signed in, but about the user themself: no tenant id in the path.
SELF: set[Route] = {
    ("GET", p("/auth/me")),
    ("PATCH", p("/auth/me")),
    ("DELETE", p("/auth/me")),
    ("GET", p("/auth/me/deletion")),
    ("POST", p("/auth/password")),
    ("POST", p("/auth/email/resend")),
    ("POST", p("/auth/{provider}/link")),
    ("POST", p("/auth/{provider}/unlink")),
    ("GET", p("/orgs")),
    ("POST", p("/orgs")),
    ("POST", p("/invitations/accept")),
    ("GET", p("/invitations/mine")),
    ("POST", p("/invitations/{invitation_id}/accept")),
    ("POST", p("/invitations/{invitation_id}/decline")),
}
INGEST: set[Route] = {("POST", p("/ingest"))}
# Org/project routes that only an admin may call. Every other org/project route must be a GET.
ADMIN: set[Route] = {
    ("PATCH", p("/orgs/{org_id}")),
    ("DELETE", p("/orgs/{org_id}")),
    ("POST", p("/orgs/{org_id}/members")),
    ("PATCH", p("/orgs/{org_id}/members/{user_id}")),
    ("DELETE", p("/orgs/{org_id}/members/{user_id}")),  # a viewer may only remove themself
    ("POST", p("/orgs/{org_id}/invitations")),
    ("GET", p("/orgs/{org_id}/invitations")),
    ("DELETE", p("/orgs/{org_id}/invitations/{invitation_id}")),
    ("GET", p("/orgs/{org_id}/member-search")),
    ("POST", p("/orgs/{org_id}/projects")),
    ("GET", p("/orgs/{org_id}/audit-log")),
    ("PATCH", p("/projects/{project_id}")),
    ("DELETE", p("/projects/{project_id}")),
    ("POST", p("/projects/{project_id}/api-key")),
    ("DELETE", p("/projects/{project_id}/api-key")),
    ("PATCH", p("/projects/{project_id}/findings/{finding_id}/status")),
    ("PATCH", p("/projects/{project_id}/findings/status")),
}


def is_tenant(route: Route) -> bool:
    return "{org_id}" in route[1] or "{project_id}" in route[1]


TENANT = [r for r in ROUTES if is_tenant(r)]
NEEDS_USER = sorted(SELF | set(TENANT))

# A valid body for each admin write, so a 403 cannot hide behind a 422.
BODIES: dict[Route, dict[str, Any]] = {
    ("PATCH", p("/orgs/{org_id}")): {"name": "Renamed"},
    ("DELETE", p("/orgs/{org_id}")): {"confirmName": "FAST FYP"},
    ("POST", p("/orgs/{org_id}/members")): {"email": "someone@example.com", "role": "viewer"},
    ("PATCH", p("/orgs/{org_id}/members/{user_id}")): {"role": "viewer"},
    ("POST", p("/orgs/{org_id}/invitations")): {"email": "someone@example.com", "role": "viewer"},
    ("POST", p("/orgs/{org_id}/projects")): {"name": "another"},
    ("PATCH", p("/projects/{project_id}")): {"name": "renamed"},
    ("DELETE", p("/projects/{project_id}")): {"confirmName": "vulnerable-shop"},
    ("PATCH", p("/projects/{project_id}/findings/{finding_id}/status")): {
        "status": "dismissed",
        "note": "false positive",
    },
}


@dataclass
class World:
    admin: SignedInUser
    viewer: SignedInUser
    outsider: SignedInUser
    key: str
    ids: dict[str, str]
    query: dict[Route, dict[str, str]]
    bodies: dict[Route, dict[str, Any]]

    def url(self, path: str) -> str:
        for name, value in self.ids.items():
            path = path.replace("{" + name + "}", value)
        assert "{" not in path, f"no test id for {path}"
        return path


async def build_world(make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]) -> World:
    admin = await make_user("alice@example.com")
    viewer = await make_user("bob@example.com")
    outsider = await make_user("carol@example.com")
    await create_org(outsider, "Carol's own org")  # the outsider is an admin elsewhere
    org_id = await create_org(admin)
    project_id = await create_project(admin, org_id)
    await add_member(admin, org_id, viewer.email)
    key = (await admin.client.post(p(f"/projects/{project_id}/api-key"))).json()["key"]
    async with scanner(key) as cli:
        for batch in (["a", "b"], ["a"]):
            response = await cli.post(p("/ingest"), json=payload([finding(n) for n in batch]))
            assert response.status_code == 201, response.text
    findings = (await admin.client.get(p(f"/projects/{project_id}/findings"))).json()["items"]
    scans = (await admin.client.get(p(f"/projects/{project_id}/scans"))).json()["items"]
    await verify_email(admin.email)  # only verified admins may invite
    invitation = await admin.client.post(
        p(f"/orgs/{org_id}/invitations"), json={"email": "dave@example.com", "role": "viewer"}
    )
    assert invitation.status_code == 201, invitation.text
    return World(
        admin=admin,
        viewer=viewer,
        outsider=outsider,
        key=key,
        ids={
            "org_id": org_id,
            "project_id": project_id,
            "finding_id": findings[0]["id"],
            "user_id": admin.id,  # acting on someone else, not on yourself
            "invitation_id": invitation.json()["id"],
            "provider": "github",
        },
        query={
            ("GET", p("/projects/{project_id}/scans/compare")): {
                "from": scans[1]["id"],
                "to": scans[0]["id"],
            },
            ("GET", p("/projects/{project_id}/reports/export")): {"format": "json"},
            ("GET", p("/orgs/{org_id}/member-search")): {"q": "bob"},
        },
        bodies={
            ("PATCH", p("/projects/{project_id}/findings/status")): {
                "ids": [f["id"] for f in findings],
                "status": "dismissed",
            },
        },
    )


async def call(client: httpx.AsyncClient, world: World, route: Route) -> httpx.Response:
    method, path = route
    body = world.bodies.get(route, BODIES.get(route))
    # Like the frontend: the CSRF token goes with every call (export is a GET that needs it).
    token = client.cookies.get("aegis_csrf")
    return await client.request(
        method,
        world.url(path),
        params=world.query.get(route),
        json=body if body is not None or method != "GET" else None,
        headers={"X-CSRF-Token": token} if token else None,
    )


def test_every_route_is_classified(app: FastAPI) -> None:
    groups = [PUBLIC, SELF, INGEST, ADMIN]
    known = set().union(*groups) | set(TENANT)
    unclassified = [r for r in ROUTES if r not in known]
    assert not unclassified, f"put these routes in PUBLIC, SELF, INGEST or ADMIN: {unclassified}"
    stale = [r for g in groups for r in g if r not in ROUTES]
    assert not stale, f"these routes no longer exist: {stale}"
    assert all(is_tenant(r) for r in ADMIN)
    assert not (PUBLIC & SELF)
    assert not (set(TENANT) & (PUBLIC | SELF | INGEST))
    # A write a viewer may make must be a conscious decision, so every tenant write is ADMIN.
    writes = [r for r in TENANT if r[0] != "GET" and r not in ADMIN]
    assert not writes, f"tenant writes outside ADMIN: {writes}"
    # Nothing hides from the OpenAPI contract (and so from this list).
    documented = {(m.upper(), path) for path, ops in app.openapi()["paths"].items() for m in ops}
    assert set(ROUTES) == documented


async def test_outsider_gets_404_on_every_org_and_project_route(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    world = await build_world(make_user, scanner)
    failures = [
        (route, response.status_code)
        for route in TENANT
        if (response := await call(world.outsider.client, world, route)).status_code != 404
    ]
    assert not failures, failures


async def test_viewer_reads_everything_and_is_refused_every_admin_action(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    world = await build_world(make_user, scanner)
    failures = []
    for route in TENANT:
        response = await call(world.viewer.client, world, route)
        expected_ok = route not in ADMIN
        if (expected_ok and not response.is_success) or (
            not expected_ok and response.status_code != 403
        ):
            failures.append((route, response.status_code, response.text[:120]))
    assert not failures, failures
    # Nothing changed: the admin still sees the same org, project, key and finding status.
    finding = await world.admin.client.get(
        world.url(p("/projects/{project_id}/findings/{finding_id}"))
    )
    assert finding.json()["status"] == "open"
    assert (await world.admin.client.get(world.url(p("/projects/{project_id}/api-key")))).json()[
        "active"
    ]


async def test_no_session_gets_401_on_every_route_that_needs_a_user(
    make_user: MakeUser,
    scanner: Callable[[str], httpx.AsyncClient],
    client_factory: Callable[[], ApiClient],
) -> None:
    world = await build_world(make_user, scanner)
    async with client_factory() as anonymous:
        await anonymous.get(
            p("/auth/csrf")
        )  # passes the CSRF check, so the 401 is about the session
        failures = [
            (route, response.status_code)
            for route in NEEDS_USER
            if (response := await call(anonymous, world, route)).status_code != 401
        ]
    assert not failures, failures


async def test_api_key_works_only_for_ingest(
    make_user: MakeUser, scanner: Callable[[str], httpx.AsyncClient]
) -> None:
    world = await build_world(make_user, scanner)
    async with scanner(world.key) as cli:
        # A key is never a session: 401, or 403 where the CSRF check stops the call first.
        failures = [
            (route, status)
            for route in NEEDS_USER
            if (status := (await call(cli, world, route)).status_code) not in (401, 403)
        ]
    assert not failures, failures
