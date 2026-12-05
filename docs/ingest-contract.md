# Ingest contract (scanner → platform), revision 1.1

This is the agreement between the scanner packages in
[`aegiscode`](https://github.com/aegiscode-fyp/aegiscode) (CLI, CI, VS Code, MCP) and this
platform. It implements the zero-upload rule of the SRS (FR-10/FR-12, NFR-05): **no source code
ever leaves the developer's machine.** The platform receives what a finding is, how severe it is
and where it is (a project-relative file and line, or an endpoint and parameter name), and
nothing else.

The wire format keeps `"schemaVersion": "1.0"`: no uploader was released with revision 1.0, so
1.0 is finalized here. Any change after the first release gets a new `schemaVersion`.

## Changes in revision 1.1

Requested by the scanner team (SRS v4, backend plan B5/B7) and implemented:

| # | Change | Where |
|---|---|---|
| 1 | `location` on findings: `file` + `line` (SAST/IAST) and/or `endpoint` + `param` (DAST). In strict mode (`--redact-paths`) `file` is `sha256:<64 hex>`. | [Fields](#fields), [Location](#location) |
| 2 | `scan.scope`: `full` \| `partial`. Only a full scan marks findings fixed. | [Processing](#what-the-platform-does-with-a-submission) |
| 3 | `submissionId` (UUID): retries are answered with the first result, nothing is stored twice. | [Retries](#retries-and-submissionid) |
| 4 | Reporting engines are merged, not replaced. | [Processing](#what-the-platform-does-with-a-submission) |
| 5 | `scan.commit` (optional full git commit id). | [Fields](#fields) |
| 6 | `ruleIds` (optional, max 10). | [Fields](#fields) |
| 7 | OWASP Top 10 **2021 and 2025**: optional `owasp` per finding; otherwise both are mapped from the CWE. | [OWASP](#owasp-top-10-2021-and-2025) |
| 8 | Rate limit 300 submissions per key per hour (was 60), with `Retry-After`. | [Responses](#responses) |
| + | `scan.durationsMs` (optional, per engine), for NFR-13 and the history screen (plan F6). | [Fields](#fields) |

Unchanged: `schemaVersion` `"1.0"`, API key format `aegis_<8>_<43>`, `AEGISCODE_URL` /
`AEGISCODE_API_KEY`, 64-hex fingerprints, 5 MB and 10,000-finding limits, `201` on success,
error shape `{"error": {...}}`, unknown fields rejected with `422`.

## Request

```
POST /api/v1/ingest
Authorization: Bearer aegis_<8 chars>_<43 chars>      (the project API key)
Content-Type: application/json
```

The scanner should read the key and the platform URL from the environment:

| Variable | Example |
|---|---|
| `AEGISCODE_URL` | `https://aegiscode.me` (local: `http://localhost:3000`) |
| `AEGISCODE_API_KEY` | `aegis_k3j9x2ab_...` (CI: a secret named `AEGISCODE_API_KEY`) |

```json
{
  "schemaVersion": "1.0",
  "submissionId": "7d9f2c1e-4b8a-4f6e-9c3d-2a1b0e5f8c47",
  "scan": {
    "startedAt": "2026-12-04T10:00:00Z",
    "finishedAt": "2026-12-04T10:01:12Z",
    "source": "ci",
    "scope": "full",
    "engines": ["SAST", "DAST"],
    "incompleteEngines": [],
    "scannerVersion": "0.1.0",
    "commit": "3f786850e387550fdab836ed7e6dc881de23001b",
    "durationsMs": { "SAST": 2710, "DAST": 284000 }
  },
  "findings": [
    {
      "fingerprint": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      "vulnerabilityType": "sql-injection",
      "severity": "high",
      "reportingEngines": ["SAST", "DAST"],
      "confidenceScore": 0.92,
      "cwe": "CWE-89",
      "location": { "file": "src/routes/users.js", "line": 42, "endpoint": "/users", "param": "id" },
      "ruleIds": ["aegiscode.javascript.sql-injection.tainted-query", "zap-40018"],
      "owasp": ["A03:2021", "A05:2025"]
    },
    {
      "fingerprint": "60303ae22b998861bce3b28f33eec1be758a213c86c93c076dbe9f558c11c752",
      "vulnerabilityType": "hardcoded-secret",
      "severity": "high",
      "reportingEngines": ["SAST"],
      "cwe": "CWE-798",
      "location": { "file": "sha256:4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a", "line": 7 }
    }
  ]
}
```

### Fields

| Field | Rule |
|---|---|
| `schemaVersion` | Exactly `"1.0"`. |
| `submissionId` | **Required.** A UUID (e.g. `crypto.randomUUID()`), generated **once per scan** and sent unchanged with every retry of that scan. See [Retries](#retries-and-submissionid). |
| `scan.startedAt`, `scan.finishedAt` | ISO-8601 **with timezone**. `finishedAt ≥ startedAt`, at most 5 minutes in the future. |
| `scan.source` | `cli` \| `ci` \| `vscode` \| `mcp` |
| `scan.scope` | **Required.** `full`: the whole project was scanned. `partial`: only part of it (one folder or file, some endpoints). A partial scan never marks anything fixed. |
| `scan.engines` | 1–3 unique values of `SAST` \| `DAST` \| `IAST`: the engines that ran. |
| `scan.incompleteEngines` | Optional (default `[]`), a subset of `scan.engines`: engines whose run finished with **warnings** (`ScanResult.warnings` not empty, e.g. a file Semgrep could not parse, or no page ZAP could load). Their findings are stored, but they never cause a finding to be marked fixed. |
| `scan.scannerVersion` | `^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$`, e.g. `0.1.0`. |
| `scan.commit` | Optional. The full git commit id: 40 (SHA-1) or 64 (SHA-256) **lowercase** hex characters. Abbreviated ids and branch names are rejected. CI uploads only default-branch scans (scanner team's rule). |
| `scan.durationsMs` | Optional. Milliseconds each engine ran (`ScanResult.durationMs`), e.g. `{"SAST": 2710, "DAST": 284000}`. Keys must be engines of this scan; values 0–86,400,000. Shown in the scan history (NFR-13). |
| `findings` | 0–10,000 items; fingerprints unique within the request. An empty list is valid ("nothing found"). |
| `fingerprint` | SHA-256, 64 lowercase hex chars. **Must be stable across scans** for the same issue (it is the finding's identity). |
| `vulnerabilityType` | Lowercase slug `^[a-z0-9][a-z0-9-]{0,127}$`. SAST: the rule's `vulnerability_type` (`sql-injection`, `nosql-injection`, `xss`, `command-injection`, `code-injection`, `path-traversal`, `ssrf`, `open-redirect`, `prototype-pollution`, `hardcoded-secret`, `weak-crypto`, `insecure-auth-config`, `unknown`). DAST: the same names for targeted attacks, otherwise the slug of the ZAP alert name (e.g. `content-security-policy-csp-header-not-set`, up to ~75 characters). |
| `severity` | `info` \| `low` \| `medium` \| `high` \| `critical` (same values as `@aegiscode/core` `Severity`). |
| `reportingEngines` | 1–3 unique engines, each also present in `scan.engines`. |
| `confidenceScore` | Optional, `0`–`1`. |
| `cwe` | Optional, `CWE-<number>`. Used for the OWASP mapping (below). |
| `location` | Optional. See [Location](#location). |
| `ruleIds` | Optional, 0–10 unique ids matching `^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`: the Semgrep rule id (`aegiscode.javascript.sql-injection.tainted-query`) and/or the ZAP plugin (`zap-40018`). A correlated finding lists the ids of all its sources (`CorrelatedFinding.ruleIds`). |
| `owasp` | Optional, 0–2 references `A01`–`A10` + `:2021` or `:2025`, at most one per edition, e.g. `["A03:2021", "A05:2025"]`. Send the rule's own `owasp` metadata **without the name** (`"A03:2021 - Injection"` → `"A03:2021"`). Used only when the CWE is in no official list (see below). |

**Any other field is rejected with 422.** There is deliberately no message, code snippet,
string value, query string, request/response or stack trace field, so a scanner bug cannot leak
source code or data. Rejected values are never echoed back in the error.

### Location

```json
"location": { "file": "src/routes/users.js", "line": 42 }                  // SAST / IAST
"location": { "endpoint": "/products", "param": "search" }                 // DAST
"location": { "file": "src/db.js", "line": 12, "endpoint": "/search", "param": "q" }  // correlated
"location": { "file": "sha256:<64 hex>", "line": 42 }                       // strict mode
```

| Key | Rule |
|---|---|
| `file` | Path **relative to the project root**, `/` as separator, 1–512 characters. Rejected: absolute paths (`/home/...`, `C:/...`, `~/...`), `.`/`..`/empty segments, backslashes, control or invisible characters (e.g. right-to-left overrides). Strict mode (`--redact-paths`): `sha256:` + 64 lowercase hex instead. |
| `line` | Optional integer ≥ 1. Needs `file`. |
| `endpoint` | The **path** of the tested URL, starting with `/`: no scheme, host, query string or fragment (`http://localhost:3000/products?search=x` → `/products`). Characters: RFC 3986 path characters plus `{}` for route templates. May also be `sha256:<64 hex>`. |
| `param` | Optional parameter **name** (never its value), `^[A-Za-z0-9_.\-\[\]:@]{1,128}$`. Needs `endpoint`. |

At least one of `file` and `endpoint` is required. Each scan updates the part it reports (code
and/or endpoint) and keeps the other part, so a SAST-only scan does not erase the endpoint of a
SAST+DAST finding, and a scan that sends no `location` keeps the stored one. The dashboard shows
the location as plain text, never as a link.

Mapping from `@aegiscode/core`: `FindingLocation.file` → `file`, `.line` → `line`;
`.url` → `endpoint` (`new URL(url).pathname`), `.param` → `param`; `.column` is not sent. For a
`CorrelatedFinding`, take the first code location and the first URL location of `locations`.

### OWASP Top 10 (2021 and 2025)

The platform stores a category for **both** editions and the dashboard has a 2021/2025 switch.
Per edition, the category is:

1. the category whose official CWE list contains `cwe` (the table is the single source of
   truth, backend plan B5 step 7 / B7);
2. otherwise the one in the finding's `owasp` (e.g. CWE-1204, weak IV, is in no list: the
   rule's `A02:2021` / `A04:2025` is used);
3. otherwise one derived from `vulnerabilityType` (e.g. `weak-crypto` → CWE-327);
4. otherwise *unmapped*.

Checked against the rule metadata of `engine-sast` (branch `feat/correlation-engine`): every
rule agrees with the table except the two JWT rules (`insecure-auth-config.jwt-insecure-options`,
`jwt-decode-without-verify`). They declare `A07` for CWE-347, which the official lists put under
Cryptographic Failures (`A02:2021`, `A04:2025`); the dashboard shows the official category.
Either change those two rules' `owasp` metadata, or give them a CWE that is listed under A07.

The CWE lists are the official "List of Mapped CWEs" of each category (owasp.org/Top10 for
2021, top10.owasp.org/2025 for 2025), plus documented additions in `compliance/owasp.py`:
CWE-943 (NoSQL injection) → Injection and CWE-1321 (prototype pollution) → Integrity Failures
in both editions, and CWE-693 (ZAP's missing security headers) → A05:2021, as ZAP tags it. In
2025, CWE-693 is officially listed under A06 Insecure Design, and SSRF (CWE-918) moved into A01
Broken Access Control.

## Retries and `submissionId`

The scanner never fails a finished scan because the upload failed (NFR-10); it keeps the result
locally and retries. Retrying is safe:

| Situation | Response |
|---|---|
| First time this `submissionId` is seen (in this project) | `201`, the scan is stored. |
| Same `submissionId`, **same payload**, already stored | `201` with **the first result**, header `Idempotent-Replayed: true`. Nothing is stored or changed again. |
| Same `submissionId`, same payload, first attempt still running | `409` `submission_in_progress`, `Retry-After: 10`. Retry later with the same id. |
| Same `submissionId`, **different payload** | `409` `submission_id_reused`. Use a new UUID for every new scan. |

A first attempt that failed on the server releases its claim, and one that died mid-way (crash)
is taken over by a retry after 10 minutes. Ids are scoped to the project. Retries count toward
the rate limit.

## Building the payload from `@aegiscode/core`

A ready-to-use implementation is in [`examples/to-ingest-payload.ts`](examples/to-ingest-payload.ts)
(`toIngestPayload(results, { source, scope, scannerVersion, commit?, redactPaths? })` and
`submitPayload(payload, { url, apiKey })`, which retries with the same `submissionId` and
honours `Retry-After`).

| `Finding` / `ScanResult` (core) | Payload | Note |
|---|---|---|
| `engine`, `findingId` | `fingerprint` | `sha256("aegiscode-fingerprint-v1\0" + engine + "\0" + findingId)`, hex. |
| `vulnerabilityType` | `vulnerabilityType` | As is (slugged to `unknown` if it does not fit the pattern). |
| `severity` | `severity` | Same five values. |
| `engine` | `reportingEngines` | A correlated finding lists all its engines. |
| `cwe` | `cwe` | Only if it matches `CWE-<number>`. |
| `location` | `location` | See [Location](#location); with `redactPaths`, `file` becomes `sha256:` of the relative path. |
| `ruleId` | `ruleIds` | `[ruleId]`; a correlated finding sends its `ruleIds`. |
| `message`, `location.column`, query string of `location.url` | **not sent** | They contain code, attack strings or values (FR-10). |
| results of each engine | `scan.engines` | One (latest) result per engine, e.g. what `FindingsStore` keeps. |
| `startedAt`, `durationMs` | `scan.startedAt` / `finishedAt`, `scan.durationsMs` | Earliest start / latest end; each engine's `durationMs`. |
| `warnings.length > 0` | `scan.incompleteEngines` | Warning texts are not sent (they contain paths and messages). |

Sending: read `AEGISCODE_URL` and `AEGISCODE_API_KEY` from the environment, show the user the
payload first (FR-11), send only over `https://` (or to `localhost`), do not follow redirects, and
never fail the scan because the upload failed (NFR-10). `submitPayload` does all of this.

## Responses

| Status | Meaning |
|---|---|
| `201` | Stored (or a replay, see above). Body: `{"submissionId", "received", "new", "fixed", "reopened"}`; `submissionId` is the scanner's UUID. |
| `401` | Missing, malformed, revoked or unknown API key (`invalid_api_key`). |
| `409` | `submission_in_progress` (with `Retry-After`) or `submission_id_reused`. |
| `413` | Body larger than 5 MB. |
| `415` | Content-Type is not `application/json`. |
| `422` | Payload does not match this contract; `error.details` lists the fields. |
| `429` | More than **300** submissions per key per hour; wait `Retry-After` seconds. |

Errors always have the shape `{"error": {"code", "message", "details"?}}`.

## What the platform does with a submission

1. Each finding is upserted by `(project, fingerprint)` in one atomic update: new ones start as
   **open**; existing ones get `lastSeenAt`, severity, CWE, OWASP categories and the reported
   part of `location` updated.
2. A finding that was **fixed** and appears again is **reopened** (status history records it).
3. **Engines are merged, never simply replaced.** An engine keeps its place on a finding unless
   it re-checked the whole project in this scan (scope `full`, not in `incompleteEngines`) and
   did not report the finding. So a SAST-only scan never removes DAST from a SAST+DAST finding.
   `ruleIds` follow the same rule: new ids are added in front (max 10) and the list is replaced
   only when every engine of the finding re-checked it.
4. Only a **full** scan marks findings fixed: an **open** or **confirmed** finding that is *not*
   in this submission, and whose reporting engines all ran **completely** in this scan, is
   marked **fixed**. A partial scan, a SAST-only scan for a DAST finding, or a SAST run that
   skipped files closes nothing. Findings an admin **dismissed** stay dismissed.
5. A scan snapshot (scope, commit, counts by severity, new/fixed/reopened) is stored for history
   and trends.

The API key is **write-only**: it can submit to its own project and cannot read anything.
