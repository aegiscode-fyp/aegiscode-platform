import createClient from "openapi-fetch";

import type { paths } from "./schema";
import { ApiError } from "./errors";

/**
 * Typed API client (types generated from the FastAPI OpenAPI document).
 *
 * - Same-origin only: requests go to /api/* on this Next.js server, which proxies to FastAPI.
 * - CSRF: every write carries the double-submit token from the readable CSRF cookie.
 * - Sessions: on 401 the client refreshes once (single-flight, shared by all requests that
 *   failed at the same time) and retries; if refreshing fails the user is sent to /login.
 */

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const CSRF_COOKIES = ["__Host-aegis_csrf", "aegis_csrf"];
const NO_REFRESH_PATHS = [
  "/api/v1/auth/login",
  "/api/v1/auth/signup",
  "/api/v1/auth/refresh",
  "/api/v1/auth/logout",
  "/api/v1/auth/csrf",
];

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split("; ")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

function currentCsrfToken(): string | null {
  for (const name of CSRF_COOKIES) {
    const value = readCookie(name);
    if (value) return value;
  }
  return null;
}

let csrfPromise: Promise<string | null> | null = null;
async function ensureCsrfToken(): Promise<string | null> {
  const existing = currentCsrfToken();
  if (existing) return existing;
  csrfPromise ??= fetch("/api/v1/auth/csrf", { credentials: "same-origin" })
    .then(async (r) => (r.ok ? ((await r.json()) as { csrfToken: string }).csrfToken : null))
    .finally(() => {
      csrfPromise = null;
    });
  return csrfPromise;
}

let refreshPromise: Promise<boolean> | null = null;
async function refreshSession(): Promise<boolean> {
  refreshPromise ??= (async () => {
    const token = await ensureCsrfToken();
    const response = await fetch("/api/v1/auth/refresh", {
      method: "POST",
      credentials: "same-origin",
      headers: token ? { "X-CSRF-Token": token } : {},
    });
    // 401 "refresh_conflict" means another tab refreshed a moment ago: its cookies are valid.
    if (response.ok) return true;
    if (response.status === 401) {
      const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
      return body?.error?.code === "refresh_conflict";
    }
    return false;
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();
export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

async function send(request: Request): Promise<Response> {
  const headers = new Headers(request.headers);
  if (UNSAFE.has(request.method)) {
    const token = await ensureCsrfToken();
    if (token) headers.set("X-CSRF-Token", token);
  }
  return fetch(new Request(request, { headers, credentials: "same-origin" }));
}

// 401 codes that mean "the access token is missing/expired/revoked" (refreshing may help).
const SESSION_ERROR_CODES = new Set(["unauthorized", "invalid_token", "session_expired", "session_revoked"]);

async function isSessionError(response: Response): Promise<boolean> {
  if (response.status !== 401) return false;
  const body = (await response.clone().json().catch(() => null)) as { error?: { code?: string } } | null;
  return SESSION_ERROR_CODES.has(body?.error?.code ?? "unauthorized");
}

async function apiFetch(input: Request): Promise<Response> {
  const retry = input.clone(); // the body can only be read once
  const response = await send(input);
  const path = new URL(input.url, window.location.origin).pathname;
  if (NO_REFRESH_PATHS.includes(path) || !(await isSessionError(response))) return response;

  if (await refreshSession()) return send(retry);
  sessionExpiredListeners.forEach((listener) => listener());
  return response;
}

/**
 * A GET that needs the CSRF header (report export): the backend refuses it without the header,
 * so a plain link from another site cannot trigger it. Same session refresh as other calls.
 */
export async function apiGetWithCsrf(path: string): Promise<Response> {
  if (!path.startsWith("/api/v1/")) throw new Error("same-origin API paths only");
  const token = await ensureCsrfToken();
  const headers = new Headers(token ? { "X-CSRF-Token": token } : {});
  return apiFetch(new Request(new URL(path, window.location.origin), { headers, credentials: "same-origin" }));
}

export const api = createClient<paths>({
  baseUrl: "",
  fetch: apiFetch,
  credentials: "same-origin",
});

/** Unwrap an openapi-fetch result: return data or throw an ApiError with a safe message. */
export async function unwrap<T>(
  promise: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await promise;
  if (error !== undefined || !response.ok) throw ApiError.from(response.status, error);
  return data as T;
}

export { ApiError };
