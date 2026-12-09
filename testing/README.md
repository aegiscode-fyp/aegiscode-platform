# Testing: aegiscode-platform

Everything we test, how to run it, and the latest results. Start with
**[reports/SUMMARY.md](reports/SUMMARY.md)**: one page with every suite, coverage, every check
and the performance numbers.

Numbers as of 5 Dec 2026 (re-run the script to refresh them):

| | |
|---|---|
| Automated tests | **458**: 337 backend + 3 performance/sample + 118 frontend (all passing) |
| Backend coverage | **94%** of `backend/app`, lines and branches |
| Static checks | ruff, ruff format, mypy `--strict`, ESLint, tsc, pip-audit, npm audit, `next build` |
| Manual checks | browser walkthroughs, logged in [manual-checks.md](manual-checks.md) |

## Run everything

```bash
testing/run-all.sh           # all suites and checks, about 2-3 minutes; refreshes reports/
testing/run-all.sh --quick   # without the performance and sample suites
```

Needs a local MongoDB (as the backend tests do), `uv` and Node 26. A failing check makes the
script exit non-zero, and the summary shows ❌ next to it. Single suites:

```bash
cd backend  && uv run pytest              # unit, API and security tests
cd backend  && uv run pytest -m perf -s   # performance against the targets
cd backend  && uv run pytest -m evidence  # regenerate samples/
cd frontend && npm test                   # Vitest unit and component tests
```

The HTML coverage pages (`reports/*/coverage/index.html`) are created locally by the script
and not committed; the coverage numbers are in the summary.

## Where the tests are

The tests live next to the code they test (the usual layout, and what CI runs). This folder
holds the runner, the results and the samples.

```
backend/tests/                      pytest; each test gets a fresh, throwaway MongoDB database
  test_auth.py                 28   sign-up, login, sessions, refresh rotation, CSRF, cookies, headers
  test_google_auth.py          16   Google sign-in: state, nonce, PKCE, ID-token checks
  test_github_auth.py          30   GitHub sign-in, linking/unlinking, account-takeover guard
  test_email_flows.py          19   verification, password reset, rate limits, escaped e-mails
  test_invitations.py           8   org invitations: accept, revoke, CSRF
  test_organizations.py        18   orgs, members, roles, last-admin rule, isolation
  test_ingest_findings.py      38   ingest API keys, size limits, fixed/reopened lifecycle, filters
  test_ingest_contract_v11.py  60   the scanner contract field by field (zero-upload rules)
  test_reports.py              16   summary, trends, OWASP 2021/2025 compliance, scanner-rule mapping
  test_export.py               24   PDF/JSON export, no partial file, CSRF, escaping, SSRF guard
  test_scan_compare_filters.py 27   compare two scans (new/fixed/unchanged), type/CWE/path/scan filters
  test_project_delete_audit_logging.py
                               16   project delete with all data, audit log, request ids, JSON logs
  test_project_list_counts.py    2   project list: open findings per severity, never across organizations
  test_route_access_matrix.py    5   EVERY route: outsiders 404, viewers 403 on admin actions, no session 401,
                                    API key only for ingest; a new route fails until it is classified
  test_findings_bulk_status.py   3   change many findings at once: all or nothing, limits, history and audit
  test_health.py                 2   liveness, readiness follows MongoDB, no hosts or errors leaked
  test_org_names.py              3   organization names unique (case/spacing ignored), rename too,
                                    existing duplicates numbered oldest-first at start-up
  test_org_delete.py             3   creator deletes org + everything in it (name typed), other admins
                                    and viewers refused, any admin once the creator left
  test_account_delete.py         3   delete own account (email + password), solo orgs deleted, others
                                    left, sessions/invitations gone, only admin must hand over first
  test_signup_code.py            5   no account until the emailed code is entered; keyed hash only;
                                    5 wrong tries end it; expiry; resend waits 60 s, old code dies
  test_invitation_experience.py  5   GitHub-style email (names escaped), invitation page data, decline
                                    by link without account, in-app accept/decline by id, unproven
                                    addresses see nothing
  test_member_search.py          5   find accounts while typing (hidden emails), pick to invite by email,
                                    literal search text, admins only
  performance/                  2   volume tests (10,000 findings) → reports/performance/
  evidence/                     1   writes samples/ (demo data only)
frontend/tests/unit/                Vitest + Testing Library (jsdom)
  export.test.ts                    download flow: file name, type and %PDF checks, no file on error
  export-menu.test.tsx              one export at a time, "Generating…", error toast
  reports-view.test.tsx             recent exports, empty and error states, names shown as text
  compare-scans-view.test.tsx       compare tabs, honest "Not reported", invalid ids ignored
  finding-filters.test.tsx          URL filters validated, search box delay, export query
  delete-project-card.test.tsx      delete only after typing the name, errors shown
  activity-view.test.tsx            activity log: admins only, sentences, user text shown as text
  redesign.test.tsx                 Ctrl+K menu, overview figures, severity bar, project risk list, table keys
  delete-organization-card.test.tsx confirm by typing the name, lists what is lost, back to /orgs
  delete-account-card.test.tsx      what is deleted/left, only-admin block, email + password needed
  theme-contrast.test.ts            WCAG AA contrast for every text pair in light + dark; dark elevation order
  brand.test.tsx                    one mark (unique gradient ids), decorative illustrations, empty-state slot
  password-input.test.tsx           show/hide password, hidden again on submit, toggle never submits
  signup-code.test.tsx              code dialog after sign-up, paste fills boxes, wrong code message
  invitation-experience.test.tsx    invitation page accept/decline/other-account, pending banner
  member-search.test.tsx            search dropdown, members not selectable, invite by pick or by address
  plan-gaps.test.tsx                bulk selection and status bar, sign-out reaching every open tab
  security-helpers.test.ts          open-redirect guard, untrusted ?error= codes, error messages
```

## What the tests prove

**Requirements (SRS v4)**

| Requirement | Covered by |
|---|---|
| FR-21–FR-24: accounts, organizations, members, roles | `test_auth`, `test_organizations`, `test_invitations`, `test_google_auth`, `test_github_auth` |
| FR-10 / FR-12: zero-upload, anonymized findings only | `test_ingest_contract_v11` (unknown fields refused, path rules, hashed paths) |
| FR-22: history kept across scans | `test_ingest_findings` (new, fixed, reopened; partial scans never mark fixed) |
| FR-22 / UC-07 step 6: compare earlier results with the current one | `test_scan_compare_filters` (`test_compare_*`, `test_fixed_is_only_certain_after_a_complete_full_scan`), `compare-scans-view.test.tsx` |
| FR-23: filter findings (severity, status, engine, OWASP, type, CWE, path, scan) | `test_scan_compare_filters` (`test_filter_*`, `test_facets_*`), `finding-filters.test.tsx` |
| FR-25: trends over time | `test_reports` (daily and per-scan trend, carry-forward, live last point) |
| FR-26: OWASP Top 10 / CWE mapping | `test_reports` (2021 and 2025 editions, compared with the scanner's 52 rules) |
| FR-27: export as PDF and JSON | `test_export`, `export.test.ts`, `export-menu.test.tsx` |
| FR-21 / plan B4: delete a project with all its data | `test_delete_removes_the_project_and_all_its_data`, `test_delete_needs_the_exact_name`, `delete-project-card.test.tsx` |
| Plan B6: audit log of admin actions | `test_admin_actions_are_recorded`, `test_project_deletion_is_recorded_and_older_entries_stay`, `activity-view.test.tsx` |
| NFR-11 / plan B9: errors reported with a reference, structured logs | `test_unexpected_errors_show_a_reference`, `test_access_lines_are_json_without_ids_or_secrets` |
| FR-28 / NFR-08: project API keys, write-only | `test_ingest_findings` (`test_key_is_write_only`, revoked keys) |
| NFR-06 / plan B4: tenant isolation on every route | `test_route_access_matrix` (route list read from the app) |
| UC-07 / plans B6, F5: change many findings at once | `test_findings_bulk_status`, `plan-gaps.test.tsx` |
| FR-21: add members by searching accounts, invitation by email | `test_member_search`, `member-search.test.tsx` |
| Plan B0: readiness follows the database | `test_health` |
| Plan F2: signing out in one tab signs out the others | `plan-gaps.test.tsx` (`sign-out across tabs`) |
| UC-07 A1: viewers read and export | `test_viewer_*`, `test_viewer_can_export_and_strangers_get_404` |
| UC-07 E4: backend errors shown, not hidden | `reports-view.test.tsx`, error states |
| UC-07 E5: failed export gives no file | `test_a_failing_renderer_delivers_no_file`, `test_a_render_that_takes_too_long_delivers_no_file`, `export.test.ts` |

**Security**

| Threat | Tests (examples) |
|---|---|
| CSRF | `test_write_without_csrf_token_is_blocked`, `test_write_with_wrong_csrf_token_is_blocked`, `test_write_without_origin_or_referer_is_blocked`, `test_a_plain_link_cannot_export` |
| Session theft / reuse | `test_refresh_token_reuse_revokes_every_session`, `test_logout_revokes_the_session_server_side`, `test_password_change_signs_out_other_sessions` |
| Cookie flags | `test_signup_creates_user_and_sets_secure_cookies`, `test_production_cookies_use_secure_prefixes` |
| NoSQL injection | `test_login_operator_injection_is_rejected`, `test_signup_rejects_operator_injection_and_unknown_fields`, export filter `{"$ne": ""}` case, `test_search_text_is_literal` (regex and `$` operators in the search box), `test_filter_values_are_validated` |
| XSS / HTML injection | `test_pdf_escapes_project_names`, `test_user_supplied_names_are_escaped_in_html`, `test_invitation_email_escapes_names`, `reports-view.test.tsx`, `compare-scans-view.test.tsx` (file path with `<img onerror>`), search text escaped in the PDF |
| SSRF / local file read (PDF) | `test_pdf_renderer_never_fetches_external_resources` |
| Open redirect | `test_open_redirect_is_blocked`, `safeNextPath` tests |
| OAuth attacks | wrong/missing state, cross-provider state, nonce, `test_github_pre_account_takeover_is_defused` |
| Access control (IDOR) | `test_route_access_matrix` (every route), `test_findings_are_isolated_between_projects`, strangers get 404 on every report/export route, `test_compare_rejects_bad_scan_ids` (a scan of another project is not found) |
| Brute force / abuse | login, forgot-password, resend, ingest and export rate limits; body size limits |
| Header injection | `test_slugify` (file name in Content-Disposition), `test_links_use_the_configured_origin_not_the_host_header` |
| Security headers | `test_security_headers_present` |
| Secrets in logs / audit | `test_access_lines_are_json_without_ids_or_secrets` (no API key, cookie or query string), `test_admin_actions_are_recorded` (key never in the audit log) |
| Destructive actions | project delete needs admin + CSRF + the typed name (`test_only_admins_delete_and_csrf_is_required`) |
| Vulnerable dependencies | `pip-audit`, `npm audit` in every run |

## Problems found while testing (and fixed)

| Found by | Problem | Fix |
|---|---|---|
| Performance test | A 2,000-row PDF took 57 s, and the render would have frozen the API for everyone | PDF capped at 500 rows (JSON keeps everything), fixed table layout, rendering moved to worker processes; other requests now stay ~1 ms during a render |
| Component test (`export-menu`) | Clicking the disabled "Generating…" button reopened the export menu | The menu trigger itself is disabled, not just the button |
| Browser check | Findings page: server and browser rendered different text (hydration mismatch) | Role-based text waits until hydration has finished (`useHydrated`) |
| Visual check of the PDF | Page header and footer fell back to a serif font | Font set on the page margins |
| Security review | `?error=constructor` in the URL could reach `Object.prototype` | Allow-list lookup with `Object.hasOwn` |
| Code review | A linked GitHub user was refused when their GitHub e-mail became unverified | Look up by GitHub id first; e-mail checks only when linking or creating |
| Code review | With the new type/CWE/path filters, Export would have listed more findings than the screen shows | Export accepts the same filters and names them in the PDF |
| Browser check | The compare page breadcrumb stopped at the project name | Breadcrumb shows Scans › Compare |
| Test (`test_unexpected_errors_show_a_reference`) | 500 errors had no request id: Starlette's error handler runs outside the logging middleware | The id is also kept on the request scope and read there |
| Test (full suite) | The text log filter overwrote a request id already on the log record | It only fills in a missing id |
| Browser check | Activity said "1 scans" and "Sql injection" | Plural helper and the findings page's name formatter |
| Browser check (UI redesign) | Overview figures read wrong for a second (6 open instead of 25) because of a counting animation | Animation removed; figures render their real value at once (test in `redesign.test.tsx`) |
| Browser check (UI redesign) | Opening the Ctrl+K menu crashed the page: the new shadcn `CommandDialog` no longer adds the `<Command>` root | Root added; covered by `redesign.test.tsx` |
| Browser check (UI redesign) | Enter in the Ctrl+K menu did nothing: item values changed while data loaded, so cmdk dropped the selection | Values no longer include the changing group name |
| Contrast review (UI redesign) | Yellow/orange severity text on white failed contrast | Severity colour moved to the dot, tint and ring; label text stays near the foreground colour |
| Browser check (UI redesign) | On a phone-width screen the header's theme button was pushed off screen, causing sideways scrolling | Search button becomes icon-only below 640 px |
| Browser check (UI redesign) | Project setup card said file paths are never sent, but the contract sends project-relative locations | Text corrected to match the ingest contract |

## Samples

[samples/](samples/) holds a generated PDF report, its pages as PNG images and the matching JSON
export, made from demo data (no real project). The JSON follows
[docs/report-export.schema.json](../docs/report-export.schema.json).
