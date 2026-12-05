"""Report export (FR-27, plan B8): JSON and PDF, no partial file on failure (UC-07 E5)."""

import asyncio
import io
import json
import re
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
from pypdf import PdfReader

from app.modules.reports import export as export_module
from app.modules.reports import renderer as renderer_module
from app.modules.reports.export import slugify, vulnerability_name
from app.modules.reports.models import Report
from app.modules.reports.renderer import PdfRenderer, render_pdf
from app.modules.reports.schemas import ExportDocument
from scripts.export_report_schema import schema
from tests.conftest import SignedInUser
from tests.test_ingest_findings import finding, payload, setup_project
from tests.test_organizations import add_member
from tests.test_reports import seeded

MakeUser = Callable[[str], Awaitable[SignedInUser]]
Scanner = Callable[[str], httpx.AsyncClient]


async def export(
    user: SignedInUser, project_id: str, *, csrf: bool = True, **params: Any
) -> httpx.Response:
    """Like the dashboard: a fetch that carries the CSRF header (a plain link cannot)."""
    token = user.client.cookies.get("aegis_csrf") or ""
    headers = {"X-CSRF-Token": token} if csrf else {}
    return await user.client.get(
        f"/api/v1/projects/{project_id}/reports/export", params=params, headers=headers
    )


def pdf_text(body: bytes) -> str:
    return "\n".join(page.extract_text() for page in PdfReader(io.BytesIO(body)).pages)


# ------------------------------------------------------------------ JSON
async def test_json_export(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    response = await export(alice, project_id, format="json")
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("application/json")
    assert response.headers["cache-control"] == "no-store"
    today = datetime.now(UTC).strftime("%Y%m%d")
    assert response.headers["content-disposition"] == (
        f'attachment; filename="aegiscode-vulnerable-shop-{today}.json"'
    )
    doc = ExportDocument.model_validate(response.json())  # the published schema
    body = response.json()
    assert body["schemaVersion"] == "1.0"
    assert body["project"]["name"] == "vulnerable-shop"
    # The same numbers as the dashboard endpoints.
    summary = (await alice.client.get(f"/api/v1/projects/{project_id}/reports/summary")).json()
    assert body["summary"] == summary
    assert body["compliance"]["owasp2025"]["total"] == 6
    assert body["compliance"]["owasp2021"]["total"] == 6
    # Default list: open and confirmed findings, critical first.
    assert body["filters"]["status"] == ["open", "confirmed"]
    assert doc.finding_count == len(doc.findings) == 6
    assert body["truncated"] is False
    assert [f["severity"] for f in body["findings"]][:2] == ["critical", "critical"]
    assert {"fingerprint", "location", "owaspCategory2025", "reportingEngines"} <= set(
        body["findings"][0]
    )

    records = await Report.find_all().to_list()
    assert [(r.format, r.finding_count, str(r.generated_by)) for r in records] == [
        ("json", 6, alice.id)
    ]


async def test_json_export_applies_the_findings_filters(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    critical = (await export(alice, project_id, format="json", severity="critical")).json()
    assert critical["findingCount"] == 2
    every = await export(
        alice, project_id, format="json", status=["open", "confirmed", "dismissed", "fixed"]
    )
    assert every.json()["findingCount"] == 8
    a05 = await export(alice, project_id, format="json", owasp="A05", owaspEdition="2025")
    assert {f["vulnerabilityType"] for f in a05.json()["findings"]} == {"sql-injection"}


async def test_large_exports_are_marked_truncated(
    make_user: MakeUser, scanner: Scanner, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(export_module, "MAX_EXPORT_FINDINGS", 2)
    alice, _, project_id = await seeded(make_user, scanner)
    body = (await export(alice, project_id, format="json")).json()
    assert (body["findingCount"], len(body["findings"]), body["truncated"]) == (6, 2, True)


def test_published_json_schema_is_up_to_date() -> None:
    published = json.loads(
        (Path(__file__).parents[2] / "docs" / "report-export.schema.json").read_text()
    )
    assert published == json.loads(json.dumps(schema())), (
        "run: uv run python -m scripts.export_report_schema > ../docs/report-export.schema.json"
    )


# ------------------------------------------------------------------ PDF
async def test_pdf_export_shows_the_same_numbers(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    response = await export(alice, project_id, format="pdf")
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert re.fullmatch(
        r'attachment; filename="aegiscode-vulnerable-shop-\d{8}\.pdf"',
        response.headers["content-disposition"],
    )
    assert response.content.startswith(b"%PDF-")
    text = pdf_text(response.content)
    for expected in [
        "vulnerable-shop",
        "SECURITY REPORT",
        "Open findings",
        "OWASP Top 10:2025",
        "A05:2025",
        "Injection",
        "Unmapped",
        "CWE-89",
        "SQL injection",
        "Page 1 of",
    ]:
        assert expected in text, expected
    assert "A03:2021" not in text

    c21 = pdf_text((await export(alice, project_id, format="pdf", standard="owasp2021")).content)
    assert "OWASP Top 10:2021" in c21
    assert "A03:2021" in c21


async def test_pdf_escapes_project_names(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    evil = '<img src="file:///etc/passwd"> \\" } @import url(x) <b>shop</b>'
    renamed = await alice.client.patch(f"/api/v1/projects/{project_id}", json={"name": evil})
    assert renamed.status_code == 200, renamed.text
    response = await export(alice, project_id, format="pdf")
    assert response.status_code == 200
    text = pdf_text(response.content)
    assert "<b>shop</b>" in text  # shown as text, not interpreted as HTML
    assert (
        'filename="aegiscode-img-src-file-etc-passwd-import-url-x-b-shop-b-'
        in (response.headers["content-disposition"])
    )


def test_pdf_renderer_never_fetches_external_resources(monkeypatch: pytest.MonkeyPatch) -> None:
    from weasyprint.urls import URLFetchingError

    fetcher = renderer_module._no_external_resources()
    for url in ["file:///etc/passwd", "http://169.254.169.254/latest", "data:text/css,body{}"]:
        with pytest.raises(URLFetchingError):
            fetcher.fetch(url)
    # And the renderer is always given that fetcher.
    seen: dict[str, Any] = {}

    class SpyHTML:
        def __init__(self, **kwargs: Any) -> None:
            seen.update(kwargs)

        def write_pdf(self) -> bytes:
            return b"%PDF-1.7"

    monkeypatch.setattr("weasyprint.HTML", SpyHTML)
    assert render_pdf("<p>x</p>") == b"%PDF-1.7"
    assert type(seen["url_fetcher"]).__name__ == "NoFetch"
    assert seen["base_url"] is None


async def test_a_failing_renderer_delivers_no_file(
    make_user: MakeUser, scanner: Scanner, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(_: PdfRenderer, html: str) -> bytes:
        raise RuntimeError("pango exploded")

    monkeypatch.setattr(PdfRenderer, "render", broken)
    alice, _, project_id = await seeded(make_user, scanner)
    response = await export(alice, project_id, format="pdf")
    assert response.status_code == 500
    assert response.headers["content-type"].startswith("application/json")
    assert "content-disposition" not in response.headers
    assert response.json()["error"] == {
        "code": "export_failed",
        "message": "The report could not be generated. Try again.",
    }
    assert "pango" not in response.text  # the cause is logged, not shown
    assert await Report.count() == 0


# ------------------------------------------------------------------ access and input
async def test_viewer_can_export_and_strangers_get_404(
    make_user: MakeUser, scanner: Scanner
) -> None:
    alice, org_id, project_id = await seeded(make_user, scanner)
    bob = await make_user("bob@example.com")
    await add_member(alice, org_id, "bob@example.com", "viewer")
    mallory = await make_user("mallory@example.com")
    assert (await export(bob, project_id, format="json")).status_code == 200  # UC-07 A1
    assert (await export(mallory, project_id, format="json")).status_code == 404


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"format": "docx"},
        {"format": "pdf", "standard": "owasp2017"},
        {"format": "json", "status": "all"},
        {"format": "json", "owasp": "A11"},
        {"format": "json", "owasp": '{"$ne": ""}'},
        {"format": "json", "severity": "[$ne]"},
    ],
)
async def test_export_parameters_are_validated(make_user: MakeUser, params: dict[str, str]) -> None:
    alice, _, project_id, _ = await setup_project(make_user)
    response = await export(alice, project_id, **params)
    assert response.status_code == 422


async def test_exports_are_rate_limited(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    statuses = [(await export(alice, project_id, format="json")).status_code for _ in range(21)]
    assert statuses[:20] == [200] * 20
    assert statuses[20] == 429


def test_slugify() -> None:
    assert slugify("Shop Backend (v2)") == "shop-backend-v2"
    assert slugify("Ünïcødé") == "n-c-d"
    assert slugify("---") == "project"
    assert slugify('a"b\r\nContent-Type: x') == "a-b-content-type-x"
    assert len(slugify("x" * 200)) == 50


async def test_pdf_lists_locations(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    item = finding("loc", engines=["SAST", "DAST"])
    item["location"] = {
        "file": "src/routes/users.js",
        "line": 42,
        "endpoint": "/users/{id}",
        "param": "id",
    }
    ingest = await scanner(key).post(
        "/api/v1/ingest", json=payload([item], engines=["SAST", "DAST"])
    )
    assert ingest.status_code == 201, ingest.text
    text = pdf_text((await export(alice, project_id, format="pdf")).content)
    assert "src/routes/users.js:42" in text
    assert "/users/{id} (id)" in text
    flat = " ".join(text.split())  # the engines column wraps
    assert "DAST + SAST" in flat or "SAST + DAST" in flat


async def test_a_render_that_takes_too_long_delivers_no_file(
    make_user: MakeUser, scanner: Scanner, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(renderer_module, "RENDER_TIMEOUT_SECONDS", 0.001)
    alice, _, project_id = await seeded(make_user, scanner)
    response = await export(alice, project_id, format="pdf")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "export_failed"
    assert await Report.count() == 0


async def test_renderer_runs_in_another_process() -> None:
    import os

    renderer = PdfRenderer(workers=1)
    try:
        pool, _ = renderer._ensure_started()
        pid = await asyncio.get_running_loop().run_in_executor(pool, os.getpid)
        assert pid != os.getpid()
        assert (await renderer.render("<p>hello</p>")).startswith(b"%PDF-")
    finally:
        renderer.close()


async def test_a_plain_link_cannot_export(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id = await seeded(make_user, scanner)
    plain = await export(alice, project_id, csrf=False, format="pdf")
    assert plain.status_code == 403
    assert plain.json()["error"]["code"] == "csrf_token"
    wrong = await alice.client.get(
        f"/api/v1/projects/{project_id}/reports/export",
        params={"format": "pdf"},
        headers={"X-CSRF-Token": "not-the-cookie"},
    )
    assert wrong.status_code == 403
    assert await Report.count() == 0


async def test_recent_exports_are_listed_for_members(make_user: MakeUser, scanner: Scanner) -> None:
    alice, org_id, project_id = await seeded(make_user, scanner)
    bob = await make_user("bob@example.com")
    await add_member(alice, org_id, "bob@example.com", "viewer")
    assert (await export(alice, project_id, format="pdf")).status_code == 200
    assert (await export(bob, project_id, format="json", severity="critical")).status_code == 200
    failing = await export(alice, project_id, format="docx")
    assert failing.status_code == 422  # not recorded

    response = await bob.client.get(f"/api/v1/projects/{project_id}/reports/exports")
    assert response.status_code == 200
    rows = response.json()
    assert [(r["format"], r["findingCount"]) for r in rows] == [("json", 2), ("pdf", 6)]
    assert rows[0]["generatedBy"]["id"] == bob.id
    assert set(rows[0]) == {
        "id",
        "format",
        "generatedAt",
        "generatedBy",
        "findingCount",
        "truncated",
    }

    mallory = await make_user("mallory@example.com")
    stranger = await mallory.client.get(f"/api/v1/projects/{project_id}/reports/exports")
    assert stranger.status_code == 404


def test_vulnerability_names_match_the_dashboard() -> None:
    assert vulnerability_name("sql-injection") == "SQL injection"
    assert vulnerability_name("xss") == "XSS"
    assert vulnerability_name("hardcoded-secret") == "Hardcoded secret"
    assert vulnerability_name("x-content-type-options-header-missing") == (
        "X content type options header missing"
    )
