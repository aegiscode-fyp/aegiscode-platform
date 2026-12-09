# Manual checks

Browser walkthroughs on the local dev stack (Next.js on 127.0.0.1:3000, API on 127.0.0.1:8010)
with throwaway accounts and demo data. Automated tests cover the same logic; these checks
confirm the real pages, charts and downloads in Chrome.

## 9 Dec 2026: Midnight dark theme redesign, landing illustrations

| Check | Result |
|---|---|
| Dark mode: sidebar < page < card < popover clearly separated, borders visible, navy not black | ✅ |
| Contrast measured from the theme tokens (automated): all text pairs >= 4.5:1 in light and dark; secondary text 7.6:1 on dark cards | ✅ |
| Organizations, empty projects page and create-project dialog checked in dark mode | ✅ |
| Landing page, light and dark: illustrations on the 5 feature cards, 3 steps, FAQ and closing section | ✅ |
| Closing-section glow no longer cut off at the section edge | ✅ |
| Lint, types, 118 frontend tests, production build | ✅ |

## 9 Dec 2026: brand identity ("Aegis Midnight"), one icon, illustrations

| Check | Result |
|---|---|
| Favicon (SVG + ICO), apple-touch icon, manifest icons and link-preview image all served (200) and linked in the page head | ✅ |
| Same mark in the sidebar, sign-in panel, landing page, 404 and emails | ✅ |
| 12 illustrations checked side by side in light and dark theme | ✅ |
| Empty states, 404, error page, check-your-email and sign-up code dialog show their illustration | ✅ |
| Email logo URL comes from FRONTEND_ORIGIN only, never the request's Host (test added) | ✅ |
| Names in emails still escaped; the only image is the platform logo | ✅ |
| Lint, types, 337 backend + 98 frontend tests, production build, npm audit | ✅ |

## 9 Dec 2026: toasts at the top centre, show/hide password

| Check | Result |
|---|---|
| Sign-up: eye button switches the password between hidden and shown; label reads "Show password" / "Hide password" | ✅ |
| Password is hidden again as soon as the form is submitted | ✅ |
| Same toggle on sign-in, reset password, change password and delete account | ✅ |
| Creating an organization shows the new toast at the top centre, light and dark theme | ✅ |
| Lint, types, 94 frontend tests and the production build pass | ✅ |

## 6 Dec 2026 (evening): sign-up code, unique names, deleting, GitHub-style invitations

| Check | Result |
|---|---|
| Sign-up form opens "Check your email" with a 60 s resend countdown; no user exists until the code is typed | ✅ (0 users, 1 pending, then signed in) |
| Creating "fast nuces  FYP" when "FAST NUCES FYP" exists shows "already exists" | ✅ |
| Existing duplicate names numbered at start-up ("FAST NUCES FYP 2" …), oldest kept | ✅ |
| Invitation email: inviter + organization initials, sentence, View invitation button, expiry, intended-for note | ✅ |
| Invitation page: inviter + org side by side, role, member/project count, Accept / Decline, what admins see | ✅ |
| Pending invitation banner on Organizations page; Accept joins and opens the organization | ✅ |
| Viewer sees no delete option; creator deletes after typing the name (any case) and lands on the list | ✅ after fix (singular "loses") |
| Delete-account dialog lists the organizations you leave, needs email + password | ✅ (full deletion covered by tests) |

## 6 Dec 2026: add members by search (GitHub-style invitations)

| Check | Result |
|---|---|
| Typing "sara" lists matching accounts with hidden emails (`sa•••@example.com`) and an "Invite" hint | ✅ after fix (the card cut the dropdown off) |
| Picking an account sends an invitation; toast says it expires in 7 days; pending list shows the name and hidden email | ✅ after fix (the pending list and activity log showed the full address) |
| The invitation email reaches the person's real address (Mailpit) with an accept link | ✅ |
| Arrow keys and Enter pick from the list; Escape closes it | ✅ |

## 5 Dec 2026: plan gaps (B0 readiness, B4 route matrix, B6/F5 bulk status, F2 tabs)

Run against the live stack (Next.js proxy → API → MongoDB) with a throwaway account and five demo findings.

| Check | Result |
|---|---|
| `GET /api/v1/health/ready` through the dashboard answers `{"status":"ready"}` | ✅ |
| Bulk "dismiss" of 3 findings: `updated 3`; the same call again: `updated 0, unchanged 3` | ✅ |
| Overview counts follow (open 2, dismissed 3) | ✅ |
| Bulk call without the CSRF header: 403; with an id from nowhere: 404; signed out: 401 | ✅ |
| Sidebar hide button, header show button and Ctrl+B | ✅ |
| Sign-in page: animated logo panel, form on the left | ✅ |

## 5 Dec 2026: UI redesign, part 2 (findings, settings, sign-in, mobile)

| Check | Result |
|---|---|
| Findings: status tabs with counts (Active 25, Open 22, Confirmed 3, Fixed 8, Dismissed 1, All 34) match the overview | ✅ |
| Findings: active filters shown as chips; removing a chip removes only that filter | ✅ |
| Finding panel: property list, copy fingerprint/location, CWE link opens MITRE in a new tab | ✅ |
| Finding panel: j / k and the arrow buttons step through the list ("3 of 13"); the open row is highlighted | ✅ |
| Finding panel: one-click status choice; current status marked; button says what will happen | ✅ after fix ("(now)" label overflowed) |
| Dialog and panel backdrop is a plain dim, no blur | ✅ |
| Settings pages: readable width, actions on the right of card footers | ✅ |
| Sign-in / sign-up: divider no longer overlaps the first label | ✅ after fix |
| Phone width (400 px): no sideways scrolling; search becomes an icon; project list and landing page readable | ✅ after fix (theme button was pushed off screen) |

## 5 Dec 2026: UI redesign (calm security console)

Throwaway account with 3 projects, 5 scans, 34 findings. Checked in light and dark mode.

| Check | Result |
|---|---|
| Landing page: no animated grid, shimmer or gradient text; product preview built from real components | ✅ |
| Overview: figures correct at first paint (25 open, 13 critical/high, 8 fixed, 5 scans), each figure opens the matching filtered list | ✅ after fix (counting animation removed) |
| Severity bar and legend; legend entries filter the findings list | ✅ |
| Latest scan card shows commit, per-engine duration, scanner version | ✅ |
| Project list shows open findings by severity, "Not scanned yet", key status | ✅ after API restart |
| Ctrl+K menu: opens, filters, Enter navigates, theme switch | ✅ after two fixes (see problems found) |
| Findings table: arrow keys / j k move between findings | ✅ |
| Scans, compliance, reports, members pages pick up the new styles; no console errors | ✅ |

## 5 Dec 2026: project delete (B4), Activity / audit log (B6), JSON logs (B9)

Throwaway account with one project, one scan and one status change.

| Check | Result |
|---|---|
| Sidebar shows "Activity" for the admin; page lists project created, key created (prefix only), status change with its note | ✅ |
| Project settings: "Delete project" button disabled until the name is typed | ✅ |
| Delete: toast, back to the organization, project list empty, no console errors | ✅ |
| Activity then shows "deleted project … with 2 findings and 1 scan" | ✅ after fix (plural) |
| API with `LOG_FORMAT=json`: one JSON line per request with request id, route template, status and duration; `X-Request-ID` reaches the browser through the Next.js proxy | ✅ |

## 5 Dec 2026: compare scans (F6) and new findings filters (B6)

Demo project with three scans: full (SAST+DAST), full (SAST+DAST), partial (SAST only).

| Check | Result |
|---|---|
| Scan history: each row has "Findings" and "Compare" (with the scan before); header has "Compare scans" | ✅ |
| Compare full → full: New (2), Fixed (2), Unchanged (2); the fixed rows are the two findings that went away | ✅ |
| Compare full → partial: tab says "Not reported (3)" with a note that this does not mean fixed | ✅ |
| "Findings" link of a scan opens Findings with a "Showing the findings reported by one scan" bar and all statuses | ✅ |
| Search "routes" narrows the list to the two findings under `src/routes/`; URL keeps `q=routes` | ✅ |
| CWE and Type menus list only the values in the project, with counts | ✅ |
| Breadcrumb shows Scans › Compare | ✅ after fix |
| No console errors | ✅ |

## 5 Dec 2026: report export (B8 / F8) and Reports page

| Check | Result |
|---|---|
| Overview: Export menu shows "PDF report" and "JSON data" | ✅ |
| PDF export: button shows "Generating…", then a toast; file `aegiscode-vulnerable-shop-20261205.pdf`, `application/pdf`, starts with `%PDF-` | ✅ |
| JSON export: `aegiscode-vulnerable-shop-20261205.json`, `application/json`, `schemaVersion` 1.0 | ✅ |
| Findings page with "critical" filter: JSON export lists exactly the 2 critical findings and records the filters | ✅ |
| Export URL fetched without the CSRF header (like a plain link): 403 `csrf_token`, no file | ✅ |
| Reports page: format cards, OWASP edition switch, recent exports list with who/when/count | ✅ |
| Strict CSP stays on: a script trying to `fetch()` the downloaded `blob:` URL is blocked | ✅ (as intended) |
| Findings page console: hydration mismatch found → fixed, page reloads with no console errors | ✅ after fix |
| KPI tiles match `/reports/summary` (8 open, 4 critical & high) | ✅ |

## 4 Dec 2026: overview charts (F4) and compliance page (F7)

| Check | Result |
|---|---|
| KPI tiles, severity bars, trend tooltip with seeded data | ✅ |
| Clicking the "High" bar opens Findings filtered to high (3 rows) | ✅ |
| Compliance grid: 2025 and 2021 editions, tile filters the CWE table, edition switch kept in URL | ✅ |
| No console errors | ✅ |

## 4 Dec 2026: GitHub sign-in

| Check | Result |
|---|---|
| "Continue with GitHub" redirects with state + PKCE; state cookie HttpOnly, path `/api/v1/auth/github` | ✅ |
| Linking without a session or CSRF token is refused (403) | ✅ |
| Account page: sign-in methods card; the last method cannot be unlinked | ✅ |
