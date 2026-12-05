"use client";

import { useSyncExternalStore } from "react";

import { readCookie } from "@/lib/api/client";

// Non-secret "1" flag set next to the HttpOnly session cookies. It only tells the UI whether
// to try signed-in requests; the API still authorises every call itself.
const HINT_COOKIES = ["__Host-aegis_session", "aegis_session"];
const noSubscription = () => () => {};

export function useSignedInHint(): boolean | undefined {
  return useSyncExternalStore(
    noSubscription,
    () => HINT_COOKIES.some((name) => readCookie(name) === "1"),
    () => undefined,
  );
}
