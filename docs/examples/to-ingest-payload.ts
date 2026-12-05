/**
 * Reference implementation for the scanner team: @aegiscode/core scan results -> the platform's
 * ingest payload (schema "1.0", contract revision 1.1, docs/ingest-contract.md), plus a safe
 * sender that retries with the same submissionId.
 *
 * Drop it into the package that uploads results (CLI / MCP server). It depends only on
 * node:crypto, fetch and the types of @aegiscode/core.
 *
 * Zero-upload (FR-10/FR-12): message, location.column, the query string of location.url and
 * warning texts are never copied. Locations are sent as a project-relative file + line and/or an
 * endpoint path + parameter name; with redactPaths the path is an HMAC, not the real path.
 */
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { EngineType, Finding, FindingLocation, ScanResult, Severity } from "@aegiscode/core";

export type ScanSource = "cli" | "ci" | "vscode" | "mcp";
export type ScanScope = "full" | "partial";

export interface IngestLocation {
  file?: string;
  line?: number;
  endpoint?: string;
  param?: string;
}

export interface IngestFinding {
  fingerprint: string;
  vulnerabilityType: string;
  severity: Severity;
  reportingEngines: EngineType[];
  confidenceScore?: number;
  cwe?: string;
  location?: IngestLocation;
  ruleIds?: string[];
  /** The rule's own categories, e.g. ["A03:2021", "A05:2025"]. */
  owasp?: string[];
}

export interface IngestPayload {
  schemaVersion: "1.0";
  submissionId: string;
  scan: {
    startedAt: string;
    finishedAt: string;
    source: ScanSource;
    scope: ScanScope;
    engines: EngineType[];
    incompleteEngines: EngineType[];
    scannerVersion: string;
    commit?: string;
    durationsMs?: Partial<Record<EngineType, number>>;
  };
  findings: IngestFinding[];
}

export interface PayloadOptions {
  source: ScanSource;
  /** "partial" when only part of the project was scanned (one folder, one file, some URLs). */
  scope: ScanScope;
  /** The uploading package's version, e.g. "0.1.0". */
  scannerVersion: string;
  /** Full git commit id (40 or 64 lowercase hex), e.g. process.env.GITHUB_SHA. */
  commit?: string;
  /**
   * Strict mode (--redact-paths): send an HMAC of each path instead of the path. Use a random
   * secret kept with the project (e.g. in .aegiscode/), never the API key. A plain SHA-256 of a
   * guessable path such as "src/app.js" could be reversed by hashing common file names.
   */
  redactPaths?: { key: string };
}

const MAX_FINDINGS = 10_000;
const TYPE_PATTERN = /^[a-z0-9][a-z0-9-]{0,127}$/;
const CWE_PATTERN = /^CWE-[1-9][0-9]{0,4}$/;
const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/;
const COMMIT_PATTERN = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const RULE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const PARAM_PATTERN = /^[A-Za-z0-9_.\-[\]:@]{1,128}$/;
const ENDPOINT_PATTERN = /^\/[A-Za-z0-9\-._~%!$&'()*+,;=:@/{}]{0,511}$/;
const MAX_RULE_IDS = 10;
const SEVERITY_RANK: Record<Severity, number> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };

/**
 * The finding's identity on the platform: stable across scans for the same issue, and it reveals
 * nothing. findingId is already derived from ruleId + file + line (SAST) or plugin + method +
 * URL + parameter (DAST); hashing it again gives the 64-hex form the contract requires.
 */
export function fingerprintOf(finding: Pick<Finding, "engine" | "findingId">): string {
  return createHash("sha256")
    .update(`aegiscode-fingerprint-v1\0${finding.engine}\0${finding.findingId}`)
    .digest("hex");
}

/** "Weird Custom Type!" -> "weird-custom-type"; anything unusable -> "unknown". */
function normalizeType(value: string): string {
  if (TYPE_PATTERN.test(value)) return value;
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 128)
    .replace(/-+$/, "");
  return TYPE_PATTERN.test(slug) ? slug : "unknown";
}

/** A path the platform accepts: relative, "/"-separated, no ".", ".." or empty segments. */
function relativePath(file: string): string | undefined {
  const path = file.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!path || path.length > 512 || path.startsWith("/") || path.startsWith("~")) return undefined;
  if (/^[A-Za-z]:/.test(path) || /\p{C}/u.test(path)) return undefined;
  if (path.split("/").some((part) => part === "" || part === "." || part === "..")) return undefined;
  return path;
}

function redact(value: string, options: PayloadOptions): string {
  if (!options.redactPaths) return value;
  return `sha256:${createHmac("sha256", options.redactPaths.key).update(value).digest("hex")}`;
}

/** core FindingLocation -> contract location; parts the platform would refuse are dropped. */
export function toIngestLocation(
  location: Readonly<FindingLocation>,
  options: PayloadOptions,
): IngestLocation | undefined {
  const result: IngestLocation = {};
  const file = location.file === undefined ? undefined : relativePath(location.file);
  if (file !== undefined) {
    result.file = redact(file, options);
    if (location.line !== undefined && Number.isInteger(location.line) && location.line >= 1) {
      result.line = location.line;
    }
  }
  if (location.url !== undefined) {
    let endpoint: string | undefined;
    try {
      endpoint = new URL(location.url).pathname; // drops origin, query string and fragment
    } catch {
      endpoint = undefined;
    }
    if (endpoint !== undefined && ENDPOINT_PATTERN.test(endpoint) && !endpoint.startsWith("//")) {
      result.endpoint = options.redactPaths ? redact(endpoint, options) : endpoint;
      if (location.param !== undefined && PARAM_PATTERN.test(location.param)) {
        result.param = location.param;
      }
    }
  }
  return result.file !== undefined || result.endpoint !== undefined ? result : undefined;
}

/**
 * Build the payload from the latest result of each engine (what ScanPipeline returns or
 * FindingsStore keeps). Engines whose run had warnings are reported as incomplete, so the
 * platform does not mark findings fixed that the run may simply have missed.
 *
 * A new submissionId is generated here: keep the payload (or at least its submissionId) and
 * reuse it unchanged for every retry of this scan.
 */
export function toIngestPayload(results: readonly ScanResult[], options: PayloadOptions): IngestPayload {
  if (results.length === 0) throw new Error("No scan results to send.");
  if (!VERSION_PATTERN.test(options.scannerVersion)) {
    throw new Error(`Invalid scannerVersion: ${options.scannerVersion}`);
  }
  if (options.commit !== undefined && !COMMIT_PATTERN.test(options.commit)) {
    throw new Error("commit must be the full lowercase git commit id (40 or 64 hex characters).");
  }
  const engines = results.map((result) => result.engine);
  if (new Set(engines).size !== engines.length) {
    throw new Error("Pass one result per engine (the latest one).");
  }
  const incomplete = new Set(results.filter((r) => r.warnings.length > 0).map((r) => r.engine));

  // One entry per fingerprint; the platform rejects duplicates. Keep the most severe.
  const byFingerprint = new Map<string, IngestFinding>();
  for (const result of results) {
    for (const finding of result.findings) {
      const item: IngestFinding = {
        fingerprint: fingerprintOf(finding),
        vulnerabilityType: normalizeType(finding.vulnerabilityType),
        severity: finding.severity,
        reportingEngines: [finding.engine],
      };
      if (finding.cwe && CWE_PATTERN.test(finding.cwe)) item.cwe = finding.cwe;
      const location = toIngestLocation(finding.location, options);
      if (location) item.location = location;
      if (finding.ruleId && RULE_ID_PATTERN.test(finding.ruleId)) {
        item.ruleIds = [finding.ruleId].slice(0, MAX_RULE_IDS);
      }
      const existing = byFingerprint.get(item.fingerprint);
      if (!existing || SEVERITY_RANK[item.severity] > SEVERITY_RANK[existing.severity]) {
        byFingerprint.set(item.fingerprint, item);
      }
    }
  }

  let findings = [...byFingerprint.values()];
  if (findings.length > MAX_FINDINGS) {
    // Send the most severe ones; the rest were not checked by the platform, so no engine may
    // close findings on the basis of this upload.
    findings.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
    findings = findings.slice(0, MAX_FINDINGS);
    for (const engine of engines) incomplete.add(engine);
  }

  const starts = results.map((r) => Date.parse(r.startedAt));
  const ends = results.map((r, i) => starts[i]! + Math.max(0, r.durationMs));
  const scan: IngestPayload["scan"] = {
    startedAt: new Date(Math.min(...starts)).toISOString(),
    finishedAt: new Date(Math.max(...ends)).toISOString(),
    source: options.source,
    scope: options.scope,
    engines,
    incompleteEngines: engines.filter((engine) => incomplete.has(engine)),
    scannerVersion: options.scannerVersion,
    durationsMs: Object.fromEntries(results.map((r) => [r.engine, Math.max(0, Math.round(r.durationMs))])),
  };
  if (options.commit !== undefined) scan.commit = options.commit;
  return { schemaVersion: "1.0", submissionId: randomUUID(), scan, findings };
}

export interface SubmitResult {
  ok: boolean;
  status: number;
  /** Platform response: {submissionId, received, new, fixed, reopened} or {error: {...}}. */
  body: unknown;
  /** True when the platform had already stored this submission (a successful retry). */
  replayed: boolean;
  /** Set on 429: when to try again. Keep the payload locally until then. */
  retryAfterSeconds?: number;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_ATTEMPTS = 3;
const MAX_WAIT_SECONDS = 30;

function errorCode(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || !("error" in body)) return undefined;
  const error = (body as { error: unknown }).error;
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const code = (error as { code: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

/**
 * Send the payload, retrying network errors, 5xx and 409 submission_in_progress with the same
 * submissionId (safe: the platform stores a submission once). Never throws for HTTP errors: a
 * failed upload must not invalidate a finished scan (NFR-10). Show the user
 * `JSON.stringify(payload, null, 2)` before calling this (preview, FR-11).
 */
export async function submitPayload(
  payload: IngestPayload,
  config: { url: string; apiKey: string; timeoutMs?: number },
): Promise<SubmitResult> {
  const endpoint = new URL("/api/v1/ingest", config.url);
  // The API key must never travel unencrypted, except to this machine.
  if (endpoint.protocol !== "https:" && !LOCAL_HOSTS.has(endpoint.hostname)) {
    throw new Error(`Refusing to send the API key over ${endpoint.protocol} to ${endpoint.host}; use https.`);
  }
  const body = JSON.stringify(payload); // identical bytes on every attempt
  let last: SubmitResult = { ok: false, status: 0, body: null, replayed: false };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let wait = 2 ** (attempt - 1); // 1 s, 2 s
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
        body,
        redirect: "error", // never forward the key to another address
        signal: AbortSignal.timeout(config.timeoutMs ?? 30_000),
      });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
      last = {
        ok: response.ok,
        status: response.status,
        body: parsed,
        replayed: response.headers.get("idempotent-replayed") === "true",
      };
      if (response.status === 429) {
        return { ...last, retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : 3600 };
      }
      const retryable =
        response.status >= 500 || (response.status === 409 && errorCode(parsed) === "submission_in_progress");
      if (!retryable) return last;
      if (Number.isFinite(retryAfter)) wait = retryAfter;
    } catch (error) {
      last = { ok: false, status: 0, body: { error: { message: (error as Error).message } }, replayed: false };
    }
    if (attempt < MAX_ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(wait, MAX_WAIT_SECONDS) * 1000));
    }
  }
  return last;
}
