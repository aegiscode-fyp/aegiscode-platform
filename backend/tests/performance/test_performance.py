# ruff: noqa: E501 - fixture rows and report table lines
"""Performance checks with realistic volumes. Run: uv run pytest -m perf -s

Targets: report endpoints answer in under 300 ms (plan B7) with 5,000 open findings; ingest of
the largest allowed scan (10,000 findings) succeeds well inside the scanner's timeout; a PDF
export never blocks other requests (it renders in a worker process). Results are written to
testing/reports/performance/results.{json,md} so they can be shown and compared.
"""

import asyncio
import json
import platform
import statistics
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest

from tests.conftest import SignedInUser
from tests.test_export import export
from tests.test_ingest_findings import finding, payload, setup_project

pytestmark = pytest.mark.perf

MakeUser = Callable[[str], Awaitable[SignedInUser]]
Scanner = Callable[[str], httpx.AsyncClient]
OUT = Path(__file__).parents[3] / "testing" / "reports" / "performance"
SEVERITIES = ["critical", "high", "medium", "low", "info"]
TYPES = [
    ("sql-injection", "CWE-89"),
    ("xss", "CWE-79"),
    ("path-traversal", "CWE-22"),
    ("ssrf", "CWE-918"),
    ("hardcoded-secret", "CWE-798"),
    ("weak-hash", "CWE-328"),
]
results: dict[str, Any] = {}


def findings(n: int) -> list[dict[str, Any]]:
    items = []
    for i in range(n):
        vtype, cwe = TYPES[i % len(TYPES)]
        item = finding(f"perf-{i}", severity=SEVERITIES[i % 5], vtype=vtype, cwe=cwe)
        item["location"] = {"file": f"src/module_{i % 300}/file_{i}.js", "line": i % 900 + 1}
        items.append(item)
    return items


async def timed(call: Callable[[], Awaitable[httpx.Response]], runs: int) -> dict[str, float]:
    samples = []
    for _ in range(runs):
        start = time.perf_counter()
        response = await call()
        samples.append((time.perf_counter() - start) * 1000)
        assert response.status_code == 200, response.text[:200]
    return {"median_ms": round(statistics.median(samples), 1), "max_ms": round(max(samples), 1)}


async def test_ingest_and_report_endpoints(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    start = time.perf_counter()
    response = await scanner(key).post("/api/v1/ingest", json=payload(findings(10_000)))
    ingest_s = time.perf_counter() - start
    assert response.status_code == 201, response.text[:300]
    results["ingest_10000_findings_s"] = round(ingest_s, 2)
    assert ingest_s < 30

    base = f"/api/v1/projects/{project_id}"
    endpoints = {
        "reports/summary": f"{base}/reports/summary",
        "reports/trends (90d)": f"{base}/reports/trends?range=90d",
        "reports/compliance (2025)": f"{base}/reports/compliance",
        "findings list (page 1, 25 rows)": f"{base}/findings?pageSize=25",
    }
    results["endpoints_with_10000_open_findings"] = {}
    for name, url in endpoints.items():
        stats = await timed(lambda url=url: alice.client.get(url), runs=7)
        results["endpoints_with_10000_open_findings"][name] = stats
        assert stats["median_ms"] < 300, (name, stats)  # plan B7 target


async def test_exports_do_not_block_other_requests(make_user: MakeUser, scanner: Scanner) -> None:
    alice, _, project_id, key = await setup_project(make_user)
    assert (
        await scanner(key).post("/api/v1/ingest", json=payload(findings(10_000)))
    ).status_code == 201

    start = time.perf_counter()
    response = await export(alice, project_id, format="json")
    assert response.status_code == 200
    results["json_export_10000_findings"] = {
        "seconds": round(time.perf_counter() - start, 2),
        "megabytes": round(len(response.content) / 1e6, 2),
    }

    done = False

    async def probe() -> float:
        worst = 0.0
        while not done:
            t = time.perf_counter()
            assert (await alice.client.get("/healthz")).status_code == 200
            worst = max(worst, time.perf_counter() - t)
            await asyncio.sleep(0.05)
        return worst * 1000

    task = asyncio.create_task(probe())
    start = time.perf_counter()
    response = await export(alice, project_id, format="pdf")
    done = True
    worst_ms = await task
    assert response.status_code == 200
    results["pdf_export_10000_findings_500_rows"] = {
        "seconds_including_worker_start": round(time.perf_counter() - start, 2),
        "megabytes": round(len(response.content) / 1e6, 2),
        "worst_other_request_ms_during_render": round(worst_ms, 1),
    }
    assert worst_ms < 250  # the render runs in another process


def teardown_module() -> None:
    if not results:
        return
    OUT.mkdir(parents=True, exist_ok=True)
    meta = {
        "measured_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "python": platform.python_version(),
        "machine": f"{platform.system()} {platform.machine()}",
        "note": "In-process ASGI client and a local MongoDB; no network hop.",
    }
    (OUT / "results.json").write_text(json.dumps({**meta, "results": results}, indent=2) + "\n")
    lines = [
        "# Performance results",
        "",
        f"Measured {meta['measured_at']} on {meta['machine']}, Python {meta['python']}. {meta['note']}",
        "",
        "| Measurement | Result | Target |",
        "|---|---|---|",
    ]
    if "ingest_10000_findings_s" in results:
        lines.append(
            f"| Ingest one scan of 10,000 findings | {results['ingest_10000_findings_s']} s | < 30 s |"
        )
    for name, s in results.get("endpoints_with_10000_open_findings", {}).items():
        lines.append(
            f"| GET {name}, 10,000 open findings | median {s['median_ms']} ms (max {s['max_ms']}) | < 300 ms |"
        )
    if j := results.get("json_export_10000_findings"):
        lines.append(
            f"| JSON export, 10,000 findings | {j['seconds']} s, {j['megabytes']} MB | complete file |"
        )
    if p := results.get("pdf_export_10000_findings_500_rows"):
        lines.append(
            f"| PDF export (first 500 rows) | {p['seconds_including_worker_start']} s, {p['megabytes']} MB | complete file |"
        )
        lines.append(
            f"| Slowest other request during the PDF render | {p['worst_other_request_ms_during_render']} ms | < 250 ms |"
        )
    (OUT / "results.md").write_text("\n".join(lines) + "\n")
