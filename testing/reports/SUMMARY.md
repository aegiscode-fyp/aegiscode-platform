# Test results: aegiscode-platform

Generated 05 Dec 2026, 07:28 UTC by `testing/run-all.sh`.

## Automated tests

| Suite | Passed | Failed | Skipped | Time |
|---|---|---|---|---|
| Backend: unit, API, security (pytest) | 300 | 0 | 0 | 38.8 s |
| Backend: performance + sample outputs | 3 | 0 | 0 | 16.8 s |
| Frontend: unit + component (Vitest) | 66 | 0 | 0 | 3.9 s |

## Coverage

- Backend (`app/`, line + branch): **93.5%** (details: `backend/coverage/index.html`)
- Frontend (report export, auth helpers, API client): **50.8%** lines (details: `frontend/coverage/index.html`)

## Every check

| Check | Result | Output |
|---|---|---|
| Backend tests (pytest) | ✅ pass | `backend/pytest-output.txt` |
| Backend performance + sample outputs | ✅ pass | `backend/perf-and-samples-output.txt` |
| Backend lint (ruff) | ✅ pass | `static-analysis/ruff.txt` |
| Backend format check (ruff format) | ✅ pass | `static-analysis/ruff-format.txt` |
| Backend types (mypy --strict) | ✅ pass | `static-analysis/mypy.txt` |
| Backend dependency audit (pip-audit) | ✅ pass | `static-analysis/pip-audit.txt` |
| Frontend tests (Vitest) | ✅ pass | `frontend/vitest-output.txt` |
| Frontend lint (ESLint) | ✅ pass | `static-analysis/eslint.txt` |
| Frontend types (tsc) | ✅ pass | `static-analysis/tsc.txt` |
| Frontend dependency audit (npm audit) | ✅ pass | `static-analysis/npm-audit.txt` |
| Frontend production build (next build) | ✅ pass | `static-analysis/next-build.txt` |

## Performance

Measured 2026-12-05T07:27:43+00:00 on Linux x86_64, Python 3.15.2. In-process ASGI client and a local MongoDB; no network hop.

| Measurement | Result | Target |
|---|---|---|
| Ingest one scan of 10,000 findings | 3.98 s | < 30 s |
| GET reports/summary, 10,000 open findings | median 70.9 ms (max 99.0) | < 300 ms |
| GET reports/trends (90d), 10,000 open findings | median 21.0 ms (max 28.9) | < 300 ms |
| GET reports/compliance (2025), 10,000 open findings | median 41.4 ms (max 48.1) | < 300 ms |
| GET findings list (page 1, 25 rows), 10,000 open findings | median 45.6 ms (max 63.0) | < 300 ms |
| JSON export, 10,000 findings | 1.08 s, 7.81 MB | complete file |
| PDF export (first 500 rows) | 4.54 s, 0.1 MB | complete file |
| Slowest other request during the PDF render | 5.0 ms | < 250 ms |
