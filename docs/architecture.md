# AegisCode platform: architecture

The platform is the central half of AegisCode (SRS FR-21 to FR-28, UC-07, NFR-05/06/08; DFD
processes 7.0 Ingest, 8.0 Accounts/Projects/Keys, 9.0 Reports). Scanners run on developer
machines and CI; this service stores **only findings and where they are** (type, severity, CWE, engines, and a
project-relative file + line or an endpoint path, hashed in strict mode; SRS v4 FR-10), never code,
and gives teams a dashboard.

```
 developer machine / CI                         platform (this repo)
┌──────────────────────────┐   HTTPS + API key   ┌──────────────────────────────────────────────────┐
│ SAST · DAST · IAST       │ ──── findings ────▶ │ edge (Caddy) ─▶ frontend (Next.js) ─▶ backend    │
│ code never leaves here   │   (no code/paths)   │   TLS, XFF        UI + /api proxy     (FastAPI)   │
└──────────────────────────┘                     │                                         │        │
            browser ── cookies + CSRF token ───▶ │                                       MongoDB    │
                                                 └──────────────────────────────────────────────────┘
```

## Request path and networks

`browser → edge (Caddy) → frontend (Next.js) → backend (FastAPI) → MongoDB`

- The browser only ever talks to one origin. Next.js forwards `/api/*` to FastAPI (a rewrite), so
  cookies are first-party and no CORS is needed.
- Docker networks are split per hop (`edge`, `web`, `data`): the edge cannot reach the API, the
  frontend cannot reach the database. Only the edge publishes a port (loopback by default).
- The API trusts `X-Forwarded-For` **only from the Next.js container** (`FORWARDED_ALLOW_IPS`).
  Caddy replaces whatever a client sends with the real peer address, so per-IP rate limits cannot
  be bypassed by forging the header. (Next.js forwards the header unchanged, which is why the edge
  proxy is required in deployments.)

## Backend: modular monolith

```
backend/app/
├── main.py            create_app() factory: lifespan (DB), middleware, routers, error handlers
├── core/              config, security (Argon2, JWT, API keys), cookies, middleware, rate limit,
│                      exceptions, logging
├── db/mongo.py        AsyncMongoClient + Beanie init
├── api/               v1 router, access control dependencies (OrgMember/OrgAdmin/ProjectMember/…)
├── shared/            enums, base DTOs (camelCase, strict input), pagination
└── modules/<feature>/ router → service → repository, plus schemas (DTOs) and models (documents)
    users · auth · email · invitations · organizations · projects · api_keys · ingest ·
    findings · compliance · reports
```

- **Layers.** Routers handle HTTP only; services hold the business rules; repositories are the
  only code that touches MongoDB. Everything is wired with FastAPI `Depends` (dependency
  injection), so tests can swap any piece (e.g. the Google or GitHub provider).
- **Email.** `modules/email` holds a small `Mailer` interface (SMTP in real use, an in-memory
  outbox in tests) and the message templates. Emails are sent from background tasks after the
  response, so a slow mail server never delays a request.
- **Errors.** Services raise domain errors (`NotFoundError`, `ForbiddenError`, `ConflictError`, …);
  one handler maps them to `{"error": {"code", "message"}}`. Unexpected errors return a generic 500.
- **Access control** lives in one place (`api/access.py`): every org/project route resolves the
  caller's membership first. Non-members get **404** (existence is not leaked); viewers get **403**
  on writes. The last admin of an organization cannot be removed or demoted (re-checked after the
  write to close races).
- **Reports (plan B7).** `modules/reports` answers `GET /projects/{id}/reports/summary`,
  `/trends?range=30d|90d|all&bucket=day|submission` and `/compliance?standard=owasp2025|owasp2021`
  with MongoDB aggregations. Trends come from `posture_snapshots`: after every completed scan and
  every status change, the project's open findings per severity are counted and stored (counts
  only). That keeps the trend exact when a severity changes or an admin dismisses a finding, and
  a failed snapshot never fails the scan. Today's point is always the live state. Compliance
  counts open findings once per edition: ten categories (zero rows included), a CWE table with
  official names (`compliance/cwe_names.py`) and the unmapped count (UC-07 A3). A test compares
  the OWASP table with the scanner's rule metadata (`tests/fixtures/scanner_rule_metadata.json`).
  Measured locally with 5,000 findings: 27–65 ms per endpoint (target 300 ms).
- **Report export (plan B8, FR-27).** `GET /projects/{id}/reports/export?format=pdf|json` with the
  findings filters. The whole file is built in memory before the response starts, so a failure
  is a JSON `export_failed` error and never a partial file (UC-07 E5). The PDF is a Jinja2
  template (autoescaped, no user text in CSS) rendered by WeasyPrint with every external fetch
  refused (no `file://`, no network), in a small process pool so the CPU-bound render never
  blocks the API, with a 90 s limit; it lists the first 500 findings, the JSON lists them all
  (schema: `docs/report-export.schema.json`). The endpoint needs the CSRF header like a write, so
  a plain link from another site cannot trigger it; 20 exports per user per 10 minutes. Each
  export is recorded in `reports` (SRS class Report); the file is never stored.
- **Scan comparison and filters (plan B6/F6).** `GET /projects/{id}/scans/compare?from=&to=`
  compares the fingerprint sets of two scans: new, fixed (only certain when the later scan was full
  and ran every engine of the earlier one without warnings) and unchanged. The findings list also
  filters by `type`, `cwe`, `q` (literal, case-insensitive search in file path and endpoint) and
  `scan`; `/findings/facets` feeds the filter menus. Export accepts the same filters.
- **Project delete (plan B4).** `DELETE /projects/{id}` (admins, body repeats the project name)
  removes the API key first, then the project, its findings, scans, snapshots and export records.
- **Audit log (plan B6).** `modules/audit` appends an entry to `audit_log` after every admin action
  (members, invitations, projects, API keys, finding status, organization name). Entries keep short
  labels captured at the time, never secrets; admins read them at `GET /orgs/{id}/audit-log` and on
  the Activity page. MongoDB removes entries after a year (TTL index).
- **Request logging (plan B9).** `core/request_context.py` gives every request an id (`X-Request-ID`,
  echoed or generated), writes one access line per request with the route template (no ids or query
  strings), status, duration, user and project, and shows the id in 500 errors. `LOG_FORMAT=json`
  (default in production) prints one JSON object per line.
- **Contract-first frontend.** The OpenAPI document is exported (`backend/scripts/export_openapi.py`)
  and turned into TypeScript types (`frontend/src/lib/api/schema.d.ts`); CI fails if they drift.

### Data model (MongoDB)

| Collection | Key fields | Indexes / rules |
|---|---|---|
| `users` | email, name, password_hash?, google_sub?, github_id?, email_verified | unique email; unique google_sub and github_id (partial) |
| `sessions` | user_id, refresh_token_hash, previous_token_hashes, expires_at, revoked_at | unique hash; TTL on expires_at |
| `email_tokens` | user_id, purpose (verify_email \| reset_password), token_hash (SHA-256), email, expires_at | unique token_hash; TTL; one live link per user and purpose |
| `invitations` | org_id, email, role, token_hash (SHA-256), invited_by, expires_at | unique token_hash; unique (org_id, email); TTL (7 days) |
| `organizations` | name, created_by | |
| `memberships` | org_id, user_id, role (admin \| viewer) | unique (org_id, user_id) |
| `projects` | org_id, name, name_key | unique (org_id, name_key) |
| `api_keys` | project_id, prefix, key_hash (SHA-256), status | unique key_hash; one active key per project (partial unique) |
| `findings` | project_id, fingerprint, type, severity, cwe, owasp_category (2021), owasp_category_2025, engines, rule_ids, location, status, status_history | unique (project_id, fingerprint); (project_id, status, severity) |
| `scan_submissions` | project_id, client_submission_id, payload_hash, scope, commit, engines, durations_ms, counts, new/fixed/reopened, fingerprints | (project_id, received_at); unique (project_id, client_submission_id) |
| `posture_snapshots` | project_id, at, cause (scan \| status), open_by_severity, new/fixed/reopened | (project_id, at) |
| `reports` | project_id, org_id, format, generated_by, generated_at, finding_count, truncated, filters | (project_id, generated_at) |
| `audit_log` | org_id, project_id?, actor_id?, action, details (labels only), at | (org_id, at); (org_id, project_id, at); TTL 365 days |
| `rate_limits` | key, window, count | TTL |

Every query on tenant data is filtered by `project_id`/`org_id` inside the repository (NFR-06).

## Frontend

```
frontend/src/
├── proxy.ts               per-request CSP nonce, security headers, optimistic auth redirects
├── app/                   routes: (public) landing · (auth) login/signup · (app) dashboard
├── features/<feature>/    api.ts (TanStack Query hooks), components/, hooks/, schemas.ts (zod)
├── components/ui/         shadcn/ui + Magic UI copies (owned locally, see THIRD_PARTY_NOTICES.md)
├── components/layout/     sidebar, header, org switcher, user menu, page scaffolding
└── lib/api/               typed client (openapi-fetch), errors, generated schema types
```

- **Server state** lives in TanStack Query; forms use react-hook-form + zod (mirroring the API
  rules; the API stays the source of truth).
- **API client:** same-origin only; adds the CSRF header to every write; on a session 401 it
  refreshes **once for all concurrent requests** (single-flight) and retries, otherwise sends the
  user to `/login`. Non-session 401/422 errors are never treated as "session expired".
- **Rendering:** all pages are rendered per request (needed for the CSP nonce). Data is fetched
  client-side, so dates and times are always shown in the viewer's timezone.

## Security controls

| Threat | Control |
|---|---|
| XSS | React escaping only; `dangerouslySetInnerHTML`, `innerHTML`, `eval` banned by ESLint. Strict CSP: `script-src 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`. API responses carry `default-src 'none'`. |
| CSRF | Session cookies `SameSite=Lax` (refresh: `Strict`, path `/api/v1/auth`); double-submit token (`X-CSRF-Token` must equal the CSRF cookie, constant-time compare); `Origin`/`Referer` allow-list on every write. |
| Session theft / fixation | `HttpOnly` cookies, `Secure` + `__Host-`/`__Secure-` prefixes in production; new session and CSRF token on login; 15-minute access JWT checked against the session store on every request (logout is immediate); refresh tokens stored hashed, rotated on every use, **reuse detection** revokes all sessions; password change signs out other sessions. |
| NoSQL injection | Strict Pydantic input (`extra="forbid"`, typed fields, max lengths): `{"$ne": null}` is a 422, never a query operator. Queries are built with Beanie expressions; sort/filter values come from enums. Least-privilege MongoDB user. |
| Brute force / enumeration | Rate limits per IP and per account (login, signup, refresh, OAuth, password change, email links, invitations, ingest, writes), 429 + `Retry-After`; identical login errors and a dummy Argon2 check for unknown emails. |
| OAuth attacks | Google OIDC (state + nonce + PKCE, ID token verified against Google's keys) and GitHub OAuth (state + PKCE, identity read once from the API, token never stored). The signed state cookie is scoped to one provider's path and names its provider. Only verified emails are matched to existing accounts; pre-account-takeover guard; linking from the account page needs a CSRF-protected POST and a session that is still active when the provider returns; an account always keeps one sign-in method; `next` redirects limited to in-app paths. |
| IDOR | Membership resolved for every org/project route (404 for non-members, 403 for viewers). |
| Pre-account hijacking | Only accounts with a verified email (verification link, password reset, accepted invitation, or Google / GitHub sign-in) can hold the **admin** role; admins see an "Unverified" marker on members. A completed password reset proves the inbox, verifies the email and signs out every session, so the real owner can take back an address someone registered first. |
| Emailed links | 256-bit random tokens stored as SHA-256, single use (atomic find-and-delete), short-lived, a new link replaces the old one, void if the account's address changed. The token travels in the URL fragment (`#token=`), never in a server log or `Referer`, and the page removes it from the address bar. Links are built from `FRONTEND_ORIGIN`, never from the `Host` header. |
| Email enumeration / abuse | "Forgot password" answers identically and immediately for any address (lookup and sending run after the response); limits per IP and per address. Invitations: verified admins only, 30 per hour, 100 open per org; accepting requires signing in with the invited address. |
| Email content | Every user-chosen value (names, organization) is HTML-escaped; subjects are fixed text; headers cannot carry CR/LF. SMTP uses required STARTTLS or TLS with certificate checks (`SMTP_SECURITY=none` is refused in production). Logs name only the email kind, never the address or link. |
| Code leakage (zero-upload) | Ingest schema has no free-text fields; every string has a strict pattern (paths must be project-relative, endpoints carry no query string); unknown fields → 422; every value is written with `$literal`, so a `$field` string is never read as an operator. API keys are write-only, shown once, stored as SHA-256. |
| DoS | Body limits (256 KB default, 5 MB ingest), 10,000 findings per scan, page-size caps. |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP. HSTS in production. |
| Container breakout / lateral movement | Non-root images (uid 10001), read-only root filesystems, all capabilities dropped, `no-new-privileges`, per-hop networks, MongoDB on loopback only. |
| Supply chain | Lockfiles (`uv.lock`, `package-lock.json`); CI runs `pip-audit`, `npm audit`, Ruff Bandit rules; Dependabot for uv, npm, Actions and Docker; third-party UI code reviewed and licensed (MIT/Apache-2.0/ISC). |

## Deployment notes

- Production: set `APP_ENV=production`, `SITE_ADDRESS=<domain>`, `FRONTEND_ORIGIN=https://<domain>`,
  publish 80/443 on the `edge` service. Caddy obtains TLS certificates automatically.
- If another proxy (cloud load balancer) sits in front of Caddy, add its address to Caddy's
  `trusted_proxies` so the real client IP is kept.
- The frontend image bakes the API address in at build time (`BACKEND_URL` build arg), because
  Next.js resolves rewrites during `next build`.
- Secrets live only in `.env` (git-ignored). The API refuses to start in production with a weak or
  placeholder `JWT_SECRET`.

## Decisions and trade-offs

- **Modular monolith** over microservices: one deployable, clear module boundaries, easy to split later.
- **Cookie sessions** over tokens in `localStorage`: tokens are unreachable from JavaScript.
- **Strict CSP vs. caching:** nonces require per-request rendering, so Next.js Cache Components is
  off. Inline *styles* are allowed (UI libraries set style attributes); inline *scripts* are not.
- **OWASP Top 10** 2021 and 2025 are both stored per finding (`compliance/owasp.py`, official CWE
  lists). The CWE table decides; the scanner's `owasp` refs are used only for unlisted CWEs. The
  dashboard defaults to 2025 (plan F7).
- **Signup reveals "email already registered"** (rate-limited); accepted for usability.
- **Email is optional:** with `SMTP_HOST` empty the API still runs; password accounts then stay
  unverified (viewers only, except as creator of their own org) and the UI hides email features.
- **Verification links work signed out** (another device is common); the email tells people who did
  not sign up to ignore it. Opening a link proves the inbox, never signs anyone in.
