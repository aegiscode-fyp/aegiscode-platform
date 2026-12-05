# aegiscode-platform

The central platform of **AegisCode**, a zero-upload application security tool for
JavaScript/TypeScript (FAST NUCES Final Year Project). Scanners in the
[`aegiscode`](https://github.com/aegiscode-fyp/aegiscode) repo run SAST, DAST and IAST locally and
send **only anonymized findings** here. Teams sign up, create an organization, add teammates as
admins or viewers, connect projects with write-only API keys and triage findings in a dashboard.

| Part | Stack |
|---|---|
| API | Python 3.15, FastAPI, Pydantic 2, Beanie + PyMongo async, PyJWT, Argon2 (pwdlib) |
| Database | MongoDB 8 (auth on, least-privilege app user) |
| Dashboard | Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui (restyled), IBM Plex, TanStack Query, react-hook-form + zod |
| Edge | Caddy 2 (TLS, real client IP) |

Docs: [architecture and security](docs/architecture.md) · [ingest contract for the scanner team](docs/ingest-contract.md) ·
[UI component licenses](frontend/THIRD_PARTY_NOTICES.md)

## Run it locally

Prerequisites: Docker, [uv](https://docs.astral.sh/uv/), Node.js 24.

```bash
# 1. Configuration (never commit .env)
cp .env.example .env
#    fill in MONGO_ROOT_PASSWORD, MONGO_APP_PASSWORD (also inside MONGO_URI) and JWT_SECRET:
python3 -c "import secrets; print(secrets.token_urlsafe(48))"

# 2. Database + Mailpit (a local inbox that catches every email: http://localhost:8025)
docker compose --profile dev up -d

# 3. API  (http://127.0.0.1:8010, docs at /docs in development)
cd backend
uv sync
uv run uvicorn app.main:create_app --factory --reload --port 8010

# 4. Dashboard  (http://localhost:3000), in another terminal
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000, create an account, create an organization and a project, then
generate an API key under **Project settings** and send a scan:

```bash
curl -X POST http://localhost:3000/api/v1/ingest \
  -H "Authorization: Bearer $AEGISCODE_API_KEY" \
  -H "Content-Type: application/json" \
  --data @docs/examples/scan.json
```

### Everything in Docker

```bash
docker compose --profile app up --build     # http://localhost:3000
```

Containers run as non-root with read-only filesystems; only the edge proxy publishes a port
(on 127.0.0.1). For a real deployment see "Deployment notes" in [docs/architecture.md](docs/architecture.md).

## Email (verification, password reset, invitations)

The API sends three kinds of email: a verification link after password sign-up, a password reset
link ("Forgot password?" on the sign-in page) and invitations to join an organization (Members page,
for addresses without an account). A notice is also sent whenever a password changes.

- **Development:** the `.env` values from `.env.example`'s Mailpit line (`SMTP_HOST=localhost`,
  `SMTP_PORT=1025`, `SMTP_SECURITY=none`) deliver everything to Mailpit, nothing leaves your machine.
- **Production:** any SMTP provider over TLS, for example
  - Gmail: turn on 2-Step Verification for the sending account, create an *App password*, then set
    `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURITY=starttls`, `SMTP_USERNAME=<address>`,
    `SMTP_PASSWORD=<app password>` (about 500 emails/day);
  - Brevo: `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, its SMTP login and key (300/day free).

  `MAIL_FROM` is the sender, e.g. `"AegisCode <no-reply@your-domain>"`; with Gmail it must be the
  Gmail address itself. The API refuses to start in production with `SMTP_SECURITY=none`.
- Leave `SMTP_HOST` empty to switch email off: the UI then hides "Forgot password?" and invitations.

Links in emails always point at `FRONTEND_ORIGIN` and carry their secret after `#`, so it never
reaches a server log. They are single-use; verification links last 24 hours, reset links 30 minutes,
invitations 7 days.

## Sign in with Google (optional)

The Google button appears automatically once these are set; email + password works without them.

1. [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **OAuth consent screen**:
   choose *External*, fill in the app name and support email, add the scopes `openid`, `email`, `profile`,
   and add your team's Google accounts as test users.
2. **Credentials** → **Create credentials** → **OAuth client ID** → *Web application*.
   - Authorized JavaScript origin: `http://localhost:3000`
   - Authorized redirect URI: `http://localhost:3000/api/v1/auth/google/callback`
3. Put the values in `.env` and restart the API:
   ```
   GOOGLE_CLIENT_ID=...apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=...
   ```

The same button signs existing users in and creates accounts for new ones. A Google account is
linked to an existing email/password account only when Google reports the email as verified.

**Letting anyone sign in (publishing the app).** In *Testing* mode only the listed test users
(at most 100) can sign in. To open it to every Google account, once the site runs on its domain:

1. **Google Auth Platform → Branding:** application home page `https://<domain>/`, privacy policy
   `https://<domain>/privacy`, terms of service `https://<domain>/terms`, and `<domain>` under
   *Authorized domains*. Do not upload a logo: that alone triggers Google's brand review.
2. **Clients →** the web client: add origin `https://<domain>` and redirect URI
   `https://<domain>/api/v1/auth/google/callback`.
3. **Audience → Publish app.** With only `openid`, `email` and `profile`, no Google review is needed.

## Sign in with GitHub (optional)

The GitHub button appears automatically once these are set.

1. Create an **OAuth App** (not a *GitHub App*, which this project does not use):
   - For the team (organization owners): open the `aegiscode-fyp` organization → **Settings** →
     at the very bottom of the left sidebar expand **Developer settings** → **OAuth Apps** →
     **New OAuth App**. Direct link:
     `https://github.com/organizations/aegiscode-fyp/settings/applications/new`
   - Or for your own account: <https://github.com/settings/developers> → **New OAuth App**.
2. Fill in the form (it has only these fields):
   - Application name: `AegisCode (local)`
   - Homepage URL: `http://localhost:3000` (shown to users only; not used for sign-in)
   - Authorization callback URL: `http://localhost:3000/api/v1/auth/github/callback`
     (this is the redirect URL; it must match exactly: `localhost`, not `127.0.0.1`, no trailing `/`)
   - Leave *Enable Device Flow* off.
3. **Register application**, copy the **Client ID**, then **Generate a new client secret** and copy
   it at once (GitHub shows it only once). Put both in `.env`, never in git or chat:
   ```
   GITHUB_CLIENT_ID=Ov23li...
   GITHUB_CLIENT_SECRET=...
   ```
   Set both or neither: with only the ID the API refuses to start.
4. Restart the API (it reads `.env` at start-up). The dashboard needs no restart:
   `GET /api/v1/auth/providers` now says `"github": true` and the button appears.
5. On the VPS, create a second OAuth App with `https://<domain>` and
   `https://<domain>/api/v1/auth/github/callback` (an OAuth App has one callback URL), and keep
   the local app for development.

| Problem | Cause |
|---|---|
| GitHub says *The redirect_uri is not associated with this application* | the callback URL in the OAuth App differs from the one above |
| No GitHub button | the API was not restarted, or `GITHUB_CLIENT_ID` is empty or misspelled |
| The API does not start | `GITHUB_CLIENT_ID` is set but `GITHUB_CLIENT_SECRET` is empty |

The app asks only for `read:user` and `user:email` (no repository access) and uses PKCE. A GitHub
account is matched to an existing account by its **primary, verified** email; signed-in users can
also link or unlink GitHub and Google under **Account** (an account always keeps one way to sign in).
Unlike Google, there is no review or publishing step: any GitHub user can sign in.

## Development

| Task | Command |
|---|---|
| Backend tests (needs `docker compose --profile dev up -d`) | `cd backend && uv run pytest` |
| Backend lint / format / types | `uv run ruff check . && uv run ruff format --check . && uv run mypy app scripts` |
| Backend dependency audit | `uv run pip-audit` |
| Frontend unit / component tests | `cd frontend && npm test` |
| Frontend lint / types / build | `cd frontend && npm run lint && npm run typecheck && npm run build` |
| **Everything, with saved reports** | `testing/run-all.sh` → [testing/reports/SUMMARY.md](testing/reports/SUMMARY.md) |
| Regenerate API types after changing the API | `cd frontend && npm run gen:api` |

CI (`.github/workflows/ci.yml`) runs all of the above, checks that the generated API types match
the backend, builds both images and audits dependencies. Dependabot keeps dependencies current.

## Repository layout

```
backend/            FastAPI service (modular monolith: router → service → repository per feature)
frontend/           Next.js dashboard (feature folders, typed API client, strict CSP)
docker/             MongoDB init script (least-privilege user), Caddyfile
docs/               architecture, security controls, ingest contract, report export schema
testing/            test runner, latest results (coverage, performance), sample reports
docker-compose.yml  mongo · backend · frontend · edge
```
