# AegisCode platform: architecture

The platform is the central half of AegisCode (SRS FR-21 to FR-28, UC-07, NFR-05/06/08; DFD
processes 7.0 Ingest, 8.0 Accounts/Projects/Keys, 9.0 Reports). Scanners run on developer
machines and CI; this service stores **only anonymized findings** and gives teams a dashboard.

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
  injection), so tests can swap any piece (e.g. the Google provider).
- **Email.** `modules/email` holds a small `Mailer` interface (SMTP in real use, an in-memory
  outbox in tests) and the message templates. Emails are sent from background tasks after the
  response, so a slow mail server never delays a request.
- **Errors.** Services raise domain errors (`NotFoundError`, `ForbiddenError`, `ConflictError`, …);
  one handler maps them to `{"error": {"code", "message"}}`. Unexpected errors return a generic 500.
- **Access control** lives in one place (`api/access.py`): every org/project route resolves the
  caller's membership first. Non-members get **404** (existence is not leaked); viewers get **403**
  on writes. The last admin of an organization cannot be removed or demoted (re-checked after the
  write to close races).
- **Contract-first frontend.** The OpenAPI document is exported (`backend/scripts/export_openapi.py`)
  and turned into TypeScript types (`frontend/src/lib/api/schema.d.ts`); CI fails if they drift.

### Data model (MongoDB)

| Collection | Key fields | Indexes / rules |
|---|---|---|
| `users` | email, name, password_hash?, google_sub?, email_verified | unique email; unique google_sub (partial) |
| `sessions` | user_id, refresh_token_hash, previous_token_hashes, expires_at, revoked_at | unique hash; TTL on expires_at |
| `email_tokens` | user_id, purpose (verify_email \| reset_password), token_hash (SHA-256), email, expires_at | unique token_hash; TTL; one live link per user and purpose |
| `invitations` | org_id, email, role, token_hash (SHA-256), invited_by, expires_at | unique token_hash; unique (org_id, email); TTL (7 days) |
| `organizations` | name, created_by | |
| `memberships` | org_id, user_id, role (admin \| viewer) | unique (org_id, user_id) |
| `projects` | org_id, name, name_key | unique (org_id, name_key) |
| `api_keys` | project_id, prefix, key_hash (SHA-256), status | unique key_hash; one active key per project (partial unique) |
| `findings` | project_id, fingerprint, type, severity, cwe, owasp_category, engines, status, history | unique (project_id, fingerprint) |
| `scan_submissions` | project_id, engines, counts, new/fixed/reopened, fingerprints | (project_id, received_at) |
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
| OAuth attacks | Google OIDC with state + nonce + PKCE; ID token verified against Google's keys; only verified emails are linked; pre-account-takeover guard; `next` redirects limited to in-app paths. |
| IDOR | Membership resolved for every org/project route (404 for non-members, 403 for viewers). |
| Pre-account hijacking | Only accounts with a verified email (verification link, password reset, accepted invitation or Google sign-in) can hold the **admin** role; admins see an "Unverified" marker on members. A completed password reset proves the inbox, verifies the email and signs out every session, so the real owner can take back an address someone registered first. |
| Emailed links | 256-bit random tokens stored as SHA-256, single use (atomic find-and-delete), short-lived, a new link replaces the old one, void if the account's address changed. The token travels in the URL fragment (`#token=`), never in a server log or `Referer`, and the page removes it from the address bar. Links are built from `FRONTEND_ORIGIN`, never from the `Host` header. |
| Email enumeration / abuse | "Forgot password" answers identically and immediately for any address (lookup and sending run after the response); limits per IP and per address. Invitations: verified admins only, 30 per hour, 100 open per org; accepting requires signing in with the invited address. |
| Email content | Every user-chosen value (names, organization) is HTML-escaped; subjects are fixed text; headers cannot carry CR/LF. SMTP uses required STARTTLS or TLS with certificate checks (`SMTP_SECURITY=none` is refused in production). Logs name only the email kind, never the address or link. |
| Code leakage (zero-upload) | Ingest schema has no free-text fields; unknown fields → 422. API keys are write-only, shown once, stored as SHA-256. |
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
- **OWASP Top 10 edition** is a single constant (`2021`) in `compliance/owasp.py`.
- **Signup reveals "email already registered"** (rate-limited); accepted for usability.
- **Email is optional:** with `SMTP_HOST` empty the API still runs; password accounts then stay
  unverified (viewers only, except as creator of their own org) and the UI hides email features.
- **Verification links work signed out** (another device is common); the email tells people who did
  not sign up to ignore it. Opening a link proves the inbox, never signs anyone in.
