# Test results: aegiscode-platform

Generated 05 Dec 2026, 06:58 UTC by `testing/run-all.sh`.

## Automated tests

| Suite | Passed | Failed | Skipped | Time |
|---|---|---|---|---|
| Backend: unit, API, security (pytest) | 284 | 0 | 0 | 35.5 s |
| Backend: performance + sample outputs | 3 | 0 | 0 | 15.9 s |
| Frontend: unit + component (Vitest) | 60 | 0 | 0 | 1.7 s |

## Coverage

- Backend (`app/`, line + branch): **93.0%** (details: `backend/coverage/index.html`)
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

Measured 2026-12-05T06:57:23+00:00 on Linux x86_64, Python 3.15.2. In-process ASGI client and a local MongoDB; no network hop.

| Measurement | Result | Target |
|---|---|---|
| Ingest one scan of 10,000 findings | 3.94 s | < 30 s |
| GET reports/summary, 10,000 open findings | median 65.7 ms (max 89.5) | < 300 ms |
| GET reports/trends (90d), 10,000 open findings | median 18.2 ms (max 19.3) | < 300 ms |
| GET reports/compliance (2025), 10,000 open findings | median 40.9 ms (max 43.0) | < 300 ms |
| GET findings list (page 1, 25 rows), 10,000 open findings | median 46.0 ms (max 64.7) | < 300 ms |
| JSON export, 10,000 findings | 0.92 s, 7.81 MB | complete file |
| PDF export (first 500 rows) | 3.93 s, 0.1 MB | complete file |
| Slowest other request during the PDF render | 1.4 ms | < 250 ms |
