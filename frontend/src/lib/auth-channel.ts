/**
 * Tells the other open tabs of this site that the user signed out, so they leave at once
 * instead of showing stale data until their next request fails. BroadcastChannel is
 * same-origin only and carries no data beyond the event name.
 */
const CHANNEL = "aegiscode-auth";
const SIGNED_OUT = "signed-out";

export function announceSignedOut() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ type: SIGNED_OUT });
  channel.close();
}

/** Calls `handler` when another tab signs out; returns the unsubscribe function. */
export function onSignedOutElsewhere(handler: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (typeof data === "object" && data !== null && (data as { type?: unknown }).type === SIGNED_OUT) {
      handler();
    }
  };
  return () => channel.close();
}
