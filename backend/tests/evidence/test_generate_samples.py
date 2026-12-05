"""Sample outputs for review. Run: uv run pytest -m evidence

Writes a sample PDF report, its pages as PNG images and the matching JSON export to
testing/samples, built from the same demo data as the report tests (no real project data).
"""

import asyncio
import shutil
from collections.abc import Awaitable, Callable
from pathlib import Path

import httpx
import pytest

from tests.conftest import SignedInUser
from tests.test_export import export
from tests.test_ingest_findings import finding, payload, setup_project

pytestmark = pytest.mark.evidence

MakeUser = Callable[[str], Awaitable[SignedInUser]]
Scanner = Callable[[str], httpx.AsyncClient]
OUT = Path(__file__).parents[3] / "testing" / "samples"

DEMO = [
    (
        "sql-injection",
        "critical",
        "CWE-89",
        ["SAST", "DAST"],
        {"file": "src/routes/users.js", "line": 42, "endpoint": "/users/{id}", "param": "id"},
    ),
    ("hardcoded-secret", "critical", "CWE-798", ["SAST"], {"file": "src/config/db.js", "line": 7}),
    (
        "xss",
        "high",
        "CWE-79",
        ["SAST", "DAST"],
        {"file": "src/views/search.ejs", "line": 18, "endpoint": "/search", "param": "q"},
    ),
    ("path-traversal", "high", "CWE-22", ["SAST"], {"file": "src/routes/files.js", "line": 31}),
    ("ssrf", "medium", "CWE-918", ["SAST"], {"file": "src/services/fetch.js", "line": 12}),
    ("csp", "medium", "CWE-693", ["DAST"], {"endpoint": "/"}),
    ("weak-hash", "low", "CWE-328", ["SAST"], {"file": "src/auth/hash.js", "line": 5}),
    ("x-powered-by-header", "info", "CWE-497", ["DAST"], {"endpoint": "/"}),
]


async def test_sample_reports(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    items = []
    for i, (vtype, severity, cwe, engines, location) in enumerate(DEMO):
        item = finding(f"demo-{i}", severity=severity, vtype=vtype, engines=engines, cwe=cwe)
        item["location"] = location
        items.append(item)
    ingest = await scanner(key).post(
        "/api/v1/ingest", json=payload(items, engines=["SAST", "DAST"])
    )
    assert ingest.status_code == 201, ingest.text

    OUT.mkdir(parents=True, exist_ok=True)
    pdf = await export(alice, project_id, format="pdf")
    data = await export(alice, project_id, format="json")
    assert pdf.status_code == data.status_code == 200
    (OUT / "sample-report.pdf").write_bytes(pdf.content)
    (OUT / "sample-report.json").write_bytes(data.content)

    for old in OUT.glob("sample-report-page-*.png"):
        old.unlink()
    if shutil.which("pdftoppm"):  # poppler-utils; optional
        args = ["-r", "70", "-png", str(OUT / "sample-report.pdf"), str(OUT / "sample-report-page")]
        process = await asyncio.create_subprocess_exec("pdftoppm", *args)
        assert await process.wait() == 0
