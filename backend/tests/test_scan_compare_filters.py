"""Scan comparison and the extra findings filters (FR-22, FR-23, UC-07 step 6; plan B6/F6)."""

from collections.abc import Awaitable, Callable
from typing import Any

import httpx
import pytest

from tests.conftest import SignedInUser
from tests.test_ingest_contract_v11 import located
from tests.test_ingest_findings import INGEST, finding, fp, payload, setup_project
from tests.test_organizations import add_member, create_org, create_project

MakeUser = Callable[[str], Awaitable[SignedInUser]]
Scanner = Callable[[str], httpx.AsyncClient]


async def ingest(scanner: Scanner, key: str, body: dict[str, Any]) -> None:
    async with scanner(key) as c:
        response = await c.post(INGEST, json=body)
        assert response.status_code == 201, response.text


async def scan_ids(user: SignedInUser, project_id: str) -> list[str]:
    """Oldest first."""
    response = await user.client.get(f"/api/v1/projects/{project_id}/scans")
    assert response.status_code == 200, response.text
    return [s["id"] for s in reversed(response.json()["items"])]


async def compare(user: SignedInUser, project_id: str, a: str, b: str) -> httpx.Response:
    return await user.client.get(
        f"/api/v1/projects/{project_id}/scans/compare", params={"from": a, "to": b}
    )


def fps(items: list[dict[str, Any]]) -> set[str]:
    return {i["fingerprint"] for i in items}


# ------------------------------------------------------------------ compare
async def test_compare_lists_new_fixed_and_unchanged(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("a"), finding("b", "critical"), finding("c")]))
    await ingest(scanner, key, payload([finding("b", "critical"), finding("d", "low")]))
    first, second = await scan_ids(alice, project_id)

    response = await compare(alice, project_id, first, second)
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["older"]["id"], body["newer"]["id"]) == (first, second)
    assert fps(body["new"]) == {fp("d")}
    assert fps(body["fixed"]) == {fp("a"), fp("c")}
    assert (body["newTotal"], body["fixedTotal"], body["unchangedTotal"]) == (1, 2, 1)
    assert body["fixedIsCertain"] is True
    assert body["listLimit"] == 500

    # The order of the two ids does not matter: "older" is always the earlier scan.
    swapped = (await compare(alice, project_id, second, first)).json()
    assert swapped["older"]["id"] == first
    assert fps(swapped["new"]) == {fp("d")}


async def test_compare_lists_most_severe_first(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("keep")]))
    await ingest(
        scanner,
        key,
        payload(
            [finding("keep"), finding("l", "low"), finding("c", "critical"), finding("m", "medium")]
        ),
    )
    first, second = await scan_ids(alice, project_id)
    body = (await compare(alice, project_id, first, second)).json()
    assert [i["severity"] for i in body["new"]] == ["critical", "medium", "low"]


@pytest.mark.parametrize(
    ("second_scope", "second_engines", "incomplete", "certain"),
    [
        ("full", ["SAST", "DAST"], [], True),
        ("partial", ["SAST", "DAST"], [], False),  # a partial scan never proves a fix
        ("full", ["SAST"], [], False),  # DAST did not run the second time
        ("full", ["SAST", "DAST"], ["DAST"], False),  # DAST ran with warnings
    ],
)
async def test_fixed_is_only_certain_after_a_complete_full_scan(
    make_user: MakeUser,
    scanner: Scanner,
    second_scope: str,
    second_engines: list[str],
    incomplete: list[str],
    certain: bool,
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("a"), finding("b")], engines=["SAST", "DAST"]))
    later = payload([finding("a")], engines=second_engines, scope=second_scope)
    later["scan"]["incompleteEngines"] = incomplete
    await ingest(scanner, key, later)
    first, second = await scan_ids(alice, project_id)
    body = (await compare(alice, project_id, first, second)).json()
    assert fps(body["fixed"]) == {fp("b")}
    assert body["fixedIsCertain"] is certain


async def test_compare_rejects_bad_scan_ids(make_user: MakeUser, scanner: Scanner) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("a")]))
    (only,) = await scan_ids(alice, project_id)

    same = await compare(alice, project_id, only, only)
    assert same.status_code == 422
    assert same.json()["error"]["code"] == "same_scan"

    missing = await compare(alice, project_id, only, "0" * 24)
    assert missing.status_code == 404

    for bad in ["nope", '{"$ne": null}', ""]:
        assert (await compare(alice, project_id, only, bad)).status_code == 422
    no_params = await alice.client.get(f"/api/v1/projects/{project_id}/scans/compare")
    assert no_params.status_code == 422

    # A scan of another project of the same organization is "not found" here.
    other_project = await create_project(alice, org_id, name="Other")
    other_key = (await alice.client.post(f"/api/v1/projects/{other_project}/api-key")).json()["key"]
    await ingest(scanner, other_key, payload([finding("z")]))
    (foreign,) = await scan_ids(alice, other_project)
    assert (await compare(alice, project_id, only, foreign)).status_code == 404


async def test_compare_access(make_user: MakeUser, scanner: Scanner) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("a")]))
    await ingest(scanner, key, payload([finding("b")]))
    first, second = await scan_ids(alice, project_id)

    viewer = await make_user("viewer@example.com")
    await add_member(alice, org_id, viewer.email, "viewer")
    assert (
        await compare(viewer, project_id, first, second)
    ).status_code == 200  # read-only is fine

    stranger = await make_user("stranger@example.com")
    await create_org(stranger)
    assert (await compare(stranger, project_id, first, second)).status_code == 404


# ------------------------------------------------------------------ findings filters
async def list_fps(user: SignedInUser, project_id: str, params: Any) -> set[str]:
    response = await user.client.get(f"/api/v1/projects/{project_id}/findings", params=params)
    assert response.status_code == 200, response.text
    return fps(response.json()["items"])


async def test_filter_by_type_cwe_and_path(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    await ingest(
        scanner,
        key,
        payload(
            [
                located("sqli", {"file": "src/routes/Users.js", "line": 3}),
                located("xss", {"file": "src/views/home.js", "line": 9}, vtype="xss", cwe="CWE-79"),
                located(
                    "dast",
                    {"endpoint": "/api/users", "param": "id"},
                    vtype="sql-injection",
                    engines=["DAST"],
                ),
                finding("nocwe", vtype="custom-check", cwe=None),
            ],
            engines=["SAST", "DAST"],
        ),
    )
    assert await list_fps(alice, project_id, {"type": "xss"}) == {fp("xss")}
    assert await list_fps(alice, project_id, [("type", "xss"), ("type", "custom-check")]) == {
        fp("xss"),
        fp("nocwe"),
    }
    assert await list_fps(alice, project_id, {"cwe": "CWE-89"}) == {fp("sqli"), fp("dast")}
    assert await list_fps(alice, project_id, {"cwe": "none"}) == {fp("nocwe")}
    # q searches the file path and the endpoint, case-insensitively.
    assert await list_fps(alice, project_id, {"q": "users"}) == {fp("sqli"), fp("dast")}
    assert await list_fps(alice, project_id, {"q": "  views/  "}) == {fp("xss")}
    assert await list_fps(
        alice, project_id, {"q": "users", "type": "sql-injection", "engine": "DAST"}
    ) == {fp("dast")}


@pytest.mark.parametrize("q", [".*", "(a+)+$", "src/[a-z]", "\\", "$where", '{"$gt": ""}'])
async def test_search_text_is_literal(make_user: MakeUser, scanner: Scanner, q: str) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([located("a", {"file": "src/app.js", "line": 1})]))
    assert await list_fps(alice, project_id, {"q": q}) == set()


async def test_search_matches_regex_characters_literally(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    await ingest(
        scanner,
        key,
        payload(
            [
                located("t", {"endpoint": "/users/{id}", "param": "id"}, engines=["DAST"]),
                located("u", {"endpoint": "/users/1", "param": "id"}, engines=["DAST"]),
            ],
            engines=["DAST"],
        ),
    )
    assert await list_fps(alice, project_id, {"q": "{id}"}) == {fp("t")}


@pytest.mark.parametrize(
    "params",
    [
        {"type": "SQL Injection"},
        {"type": "$ne"},
        {"cwe": "89"},
        {"cwe": "CWE-0"},
        {"cwe": {"$ne": None}},
        {"q": "x" * 201},
        {"scan": "nope"},
        [("type", f"t{i}") for i in range(21)],
    ],
)
async def test_filter_values_are_validated(make_user: MakeUser, params: Any) -> None:
    alice, _, project_id, _ = await setup_project(make_user)
    response = await alice.client.get(f"/api/v1/projects/{project_id}/findings", params=params)
    assert response.status_code == 422, response.text


async def test_filter_by_scan_shows_what_that_scan_reported(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    await ingest(scanner, key, payload([finding("a"), finding("b")]))
    await ingest(scanner, key, payload([finding("b"), finding("c")]))
    first, second = await scan_ids(alice, project_id)
    assert await list_fps(alice, project_id, {"scan": first}) == {fp("a"), fp("b")}
    assert await list_fps(alice, project_id, {"scan": second, "severity": "high"}) == {
        fp("b"),
        fp("c"),
    }
    missing = await alice.client.get(
        f"/api/v1/projects/{project_id}/findings", params={"scan": "0" * 24}
    )
    assert missing.status_code == 404

    other = await create_project(alice, org_id, name="Other")
    response = await alice.client.get(f"/api/v1/projects/{other}/findings", params={"scan": first})
    assert response.status_code == 404  # a scan id from another project is not found


async def test_facets_list_types_and_cwes_with_counts(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, project_id, key = await setup_project(make_user)
    url = f"/api/v1/projects/{project_id}/findings/facets"
    assert (await alice.client.get(url)).json() == {"types": [], "cwes": []}

    await ingest(
        scanner,
        key,
        payload(
            [
                finding("a"),
                finding("b"),
                finding("x", vtype="xss", cwe="CWE-79"),
                finding("s", vtype="custom-check", cwe=None),
            ]
        ),
    )
    body = (await alice.client.get(url)).json()
    assert body["types"][0] == {"value": "sql-injection", "count": 2}
    assert {t["value"] for t in body["types"]} == {"sql-injection", "xss", "custom-check"}
    assert {(c["value"], c["count"]) for c in body["cwes"]} == {
        ("CWE-89", 2),
        ("CWE-79", 1),
        (None, 1),
    }

    stranger = await make_user("stranger@example.com")
    await create_org(stranger)
    assert (await stranger.client.get(url)).status_code == 404
    viewer = await make_user("viewer@example.com")
    await add_member(alice, org_id, viewer.email, "viewer")
    assert (await viewer.client.get(url)).status_code == 200


# ------------------------------------------------------------------ export uses the same filters
async def test_export_applies_type_cwe_search_and_scan(
    make_user: MakeUser, scanner: Scanner
) -> None:
    from tests.test_export import export, pdf_text

    alice, _, project_id, key = await setup_project(make_user)
    await ingest(
        scanner,
        key,
        payload(
            [
                located("sqli", {"file": "src/routes/users.js", "line": 3}),
                located("xss", {"file": "src/views/home.js", "line": 9}, vtype="xss", cwe="CWE-79"),
            ]
        ),
    )
    await ingest(
        scanner,
        key,
        payload(
            [located("xss", {"file": "src/views/home.js", "line": 9}, vtype="xss", cwe="CWE-79")],
            scope="partial",  # nothing is marked fixed
        ),
    )
    first, second = await scan_ids(alice, project_id)

    async def exported(**params: Any) -> dict[str, Any]:
        response = await export(alice, project_id, format="json", **params)
        assert response.status_code == 200, response.text
        return dict(response.json())

    by_type = await exported(type="xss")
    assert fps(by_type["findings"]) == {fp("xss")}
    assert by_type["filters"]["type"] == ["xss"]
    assert fps((await exported(cwe="CWE-89"))["findings"]) == {fp("sqli")}
    by_search = await exported(q="  routes ")
    assert fps(by_search["findings"]) == {fp("sqli")}
    assert by_search["filters"]["q"] == "routes"
    by_scan = await exported(scan=second)
    assert fps(by_scan["findings"]) == {fp("xss")}
    assert by_scan["filters"]["scan"] == second
    assert fps((await exported(scan=first))["findings"]) == {fp("sqli"), fp("xss")}

    missing = await export(alice, project_id, format="json", scan="0" * 24)
    assert missing.status_code == 404
    for bad in [{"type": "$ne"}, {"cwe": "89"}, {"q": "x" * 201}, {"scan": "nope"}]:
        assert (await export(alice, project_id, format="json", **bad)).status_code == 422

    # The PDF names the filters; the search text is escaped like any user text.
    pdf = await export(alice, project_id, format="pdf", type="xss", q="<b>home</b>")
    assert pdf.status_code == 200, pdf.text
    text = pdf_text(pdf.content)
    assert "type XSS" in text or "type Cross-Site Scripting" in text or "type Xss" in text
    assert 'location containing "<b>home</b>"' in text
