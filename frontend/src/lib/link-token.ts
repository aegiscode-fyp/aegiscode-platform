"use client";

import { useSyncExternalStore } from "react";

/**
 * Emailed links carry their secret in the URL fragment (/reset-password#token=...). Browsers
 * never send the fragment to a server, so the token stays out of access logs, proxies and
 * Referer headers. Pages read it here, use it once, then remove it from the address bar.
 */

const TOKEN_RE = /^[A-Za-z0-9_-]{20,128}$/;
const noSubscription = () => () => {};

function valid(value: string | null): string | null {
  return value && TOKEN_RE.test(value) ? value : null;
}

function hashToken(): string | null {
  return valid(new URLSearchParams(window.location.hash.slice(1)).get("token"));
}

/**
 * The token of the link that opened this page; `undefined` during the server render, `null`
 * when there is none. With `rememberKey`, a token kept by `rememberLinkToken` (for example
 * across a sign-in) is used when the address bar no longer has one.
 */
export function useLinkToken(rememberKey?: string): string | null | undefined {
  return useSyncExternalStore(
    noSubscription,
    () => hashToken() ?? (rememberKey ? valid(sessionStorage.getItem(rememberKey)) : null),
    () => undefined,
  );
}

/** Keep the token for this tab only (sessionStorage), e.g. while the user signs in. */
export function rememberLinkToken(key: string, token: string): void {
  sessionStorage.setItem(key, token);
}

export function forgetRememberedLinkToken(key: string): void {
  sessionStorage.removeItem(key);
}

/** Remove the token from the address bar and from this history entry. */
export function stripLinkToken(): void {
  if (window.location.hash) {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  }
}
