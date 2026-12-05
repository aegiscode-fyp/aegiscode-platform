# Test results: aegiscode-platform

Generated 05 Dec 2026, 07:49 UTC by `testing/run-all.sh`.

## Automated tests

| Suite | Passed | Failed | Skipped | Time |
|---|---|---|---|---|
| Backend: unit, API, security (pytest) | 302 | 0 | 0 | 38.0 s |
| Backend: performance + sample outputs | 3 | 0 | 0 | 16.0 s |
| Frontend: unit + component (Vitest) | 74 | 0 | 0 | 5.8 s |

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

Measured 2026-12-05T07:48:52+00:00 on Linux x86_64, Python 3.15.2. In-process ASGI client and a local MongoDB; no network hop.

| Measurement | Result | Target |
|---|---|---|
| Ingest one scan of 10,000 findings | 4.01 s | < 30 s |
| GET reports/summary, 10,000 open findings | median 67.8 ms (max 77.9) | < 300 ms |
| GET reports/trends (90d), 10,000 open findings | median 27.8 ms (max 49.1) | < 300 ms |
| GET reports/compliance (2025), 10,000 open findings | median 41.4 ms (max 52.5) | < 300 ms |
| GET findings list (page 1, 25 rows), 10,000 open findings | median 46.1 ms (max 74.5) | < 300 ms |
| JSON export, 10,000 findings | 0.9 s, 7.81 MB | complete file |
| PDF export (first 500 rows) | 3.99 s, 0.1 MB | complete file |
| Slowest other request during the PDF render | 3.1 ms | < 250 ms |
