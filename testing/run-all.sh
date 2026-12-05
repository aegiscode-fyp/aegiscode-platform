#!/usr/bin/env bash
# Runs every automated check of aegiscode-platform and saves the results under testing/reports.
# Needs: MongoDB on localhost (as for the backend tests), uv, Node 26 / npm.
# Usage: testing/run-all.sh            (everything, about 2-3 minutes)
#        testing/run-all.sh --quick    (skips the performance and sample suites)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
R="$ROOT/testing/reports"
QUICK=0; [[ "${1:-}" == "--quick" ]] && QUICK=1
mkdir -p "$R/backend" "$R/frontend" "$R/static-analysis"
STATUS="$R/.status"; : > "$STATUS"

step() {  # step <name> <log file> <command...>: run, keep the output, remember pass/fail
  local name="$1" log="$2"; shift 2
  echo "==> $name"
  if "$@" > "$log" 2>&1; then echo "$name|pass|${log#"$ROOT/"}" >> "$STATUS"; echo "    pass"
  else echo "$name|FAIL|${log#"$ROOT/"}" >> "$STATUS"; echo "    FAIL (see ${log#"$ROOT/"})"; fi
}

cd "$ROOT/backend"
step "Backend tests (pytest)" "$R/backend/pytest-output.txt" \
  uv run pytest -p no:cacheprovider \
    --junitxml="$R/backend/junit.xml" \
    --html="$R/backend/report.html" --self-contained-html \
    --cov=app --cov-report=term --cov-report=html:"$R/backend/coverage" \
    --cov-report=json:"$R/backend/coverage.json"
if [[ $QUICK == 0 ]]; then
  step "Backend performance + sample outputs" "$R/backend/perf-and-samples-output.txt" \
    uv run pytest -p no:cacheprovider -m "perf or evidence" -s --junitxml="$R/backend/junit-perf.xml"
fi
step "Backend lint (ruff)" "$R/static-analysis/ruff.txt" uv run ruff check .
step "Backend format check (ruff format)" "$R/static-analysis/ruff-format.txt" uv run ruff format --check .
step "Backend types (mypy --strict)" "$R/static-analysis/mypy.txt" uv run mypy app scripts
step "Backend dependency audit (pip-audit)" "$R/static-analysis/pip-audit.txt" uv run pip-audit

cd "$ROOT/frontend"
step "Frontend tests (Vitest)" "$R/frontend/vitest-output.txt" \
  npx vitest run --coverage --reporter=default --reporter=junit --outputFile.junit="$R/frontend/junit.xml"
step "Frontend lint (ESLint)" "$R/static-analysis/eslint.txt" npm run lint
step "Frontend types (tsc)" "$R/static-analysis/tsc.txt" npx tsc --noEmit
step "Frontend dependency audit (npm audit)" "$R/static-analysis/npm-audit.txt" npm audit --omit=dev
step "Frontend production build (next build)" "$R/static-analysis/next-build.txt" npm run build

python3 "$ROOT/testing/summarize.py"
echo "Summary: testing/reports/SUMMARY.md"
! grep -q "|FAIL|" "$STATUS"
