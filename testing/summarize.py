"""Writes testing/reports/SUMMARY.md from the JUnit XML, coverage and step results."""

import json
import xml.etree.ElementTree as ET  # noqa: S405 - our own generated reports
from datetime import UTC, datetime
from pathlib import Path

R = Path(__file__).parent / "reports"


def junit(path: Path) -> dict[str, float] | None:
    if not path.exists():
        return None
    root = ET.parse(path).getroot()  # noqa: S314
    suites = [root] if root.tag == "testsuite" else list(root.iter("testsuite"))
    total = {"tests": 0, "failures": 0, "errors": 0, "skipped": 0, "time": 0.0}
    for s in suites:
        for key in total:
            total[key] += float(s.get(key, 0) or 0)
    return total


def row(name: str, data: dict[str, float] | None) -> str:
    if data is None:
        return f"| {name} | not run | | | |"
    failed = int(data["failures"] + data["errors"])
    passed = int(data["tests"] - failed - data["skipped"])
    return f"| {name} | {passed} | {failed} | {int(data['skipped'])} | {data['time']:.1f} s |"


def scrub() -> None:
    """Reports are meant to be shared: replace this machine's paths with relative ones."""
    root, home = str(R.parent.parent), str(Path.home())
    for path in R.rglob("*"):
        if path.is_file() and path.suffix in {".txt", ".html", ".json", ".xml", ".md", ".js"}:
            text = path.read_text(errors="replace")
            clean = text.replace(root + "/", "").replace(root, ".").replace(home, "~")
            if clean != text:
                path.write_text(clean)


def main() -> None:
    scrub()
    lines = [
        "# Test results: aegiscode-platform",
        "",
        f"Generated {datetime.now(UTC):%d %b %Y, %H:%M} UTC by `testing/run-all.sh`.",
        "",
        "## Automated tests",
        "",
        "| Suite | Passed | Failed | Skipped | Time |",
        "|---|---|---|---|---|",
        row("Backend: unit, API, security (pytest)", junit(R / "backend/junit.xml")),
        row("Backend: performance + sample outputs", junit(R / "backend/junit-perf.xml")),
        row("Frontend: unit + component (Vitest)", junit(R / "frontend/junit.xml")),
        "",
        "## Coverage",
        "",
    ]
    backend = R / "backend/coverage.json"
    if backend.exists():
        pct = json.loads(backend.read_text())["totals"]["percent_covered"]
        lines.append(f"- Backend (`app/`, line + branch): **{pct:.1f}%** (details: `backend/coverage/index.html`)")
    frontend = R / "frontend/coverage/coverage-summary.json"
    if frontend.exists():
        total = json.loads(frontend.read_text())["total"]
        lines.append(
            f"- Frontend (report export, auth helpers, API client): **{total['lines']['pct']:.1f}%** lines"
            " (details: `frontend/coverage/index.html`)"
        )
    lines += ["", "## Every check", "", "| Check | Result | Output |", "|---|---|---|"]
    status = R / ".status"
    for entry in status.read_text().splitlines() if status.exists() else []:
        name, result, log = entry.split("|")
        mark = "✅ pass" if result == "pass" else "❌ FAIL"
        lines.append(f"| {name} | {mark} | `{log.removeprefix('testing/reports/')}` |")
    perf = R / "performance/results.md"
    if perf.exists():
        lines += ["", perf.read_text().replace("# Performance results", "## Performance").strip()]
    (R / "SUMMARY.md").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
