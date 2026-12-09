import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before every page request:
 *  1. Builds a strict Content-Security-Policy with a fresh nonce (XSS defence-in-depth).
 *  2. Optimistic auth redirects using the non-secret "session hint" cookie. This is only
 *     for navigation UX; every API call is still authorised by the backend.
 */

const isDev = process.env.NODE_ENV === "development";

// Pages that need a signed-in user.
const PROTECTED_PREFIXES = ["/orgs", "/account", "/docs"];
// Pages that a signed-in user should skip.
const GUEST_ONLY = ["/login", "/signup"];
const SESSION_HINT_COOKIES = ["__Host-aegis_session", "aegis_session"];

function buildCsp(nonce: string, https: boolean): string {
  const directives = [
    "default-src 'self'",
    // Only scripts carrying this request's nonce (and what they load) may run.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style *attributes* are needed by the UI libraries; scripts stay strictly nonce-only.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.googleusercontent.com https://avatars.githubusercontent.com",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    // Only meaningful (and safe) when the site itself is served over HTTPS.
    ...(https ? ["upgrade-insecure-requests"] : []),
  ];
  return directives.join("; ");
}

function hasSessionHint(request: NextRequest): boolean {
  return SESSION_HINT_COOKIES.some((name) => request.cookies.get(name)?.value === "1");
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedIn = hasSessionHint(request);

  if (!signedIn && PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(login);
  }
  // "?expired" means the client already found the session unusable: show the login page even
  // if the (non-secret) hint cookie is still present, otherwise the two redirects would loop.
  if (signedIn && GUEST_ONLY.includes(pathname) && !request.nextUrl.searchParams.has("expired")) {
    return NextResponse.redirect(new URL("/orgs", request.url));
  }

  const nonce = btoa(crypto.randomUUID());
  const https =
    request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const csp = buildCsp(nonce, https);

  // Next.js reads the nonce from the request's CSP header and applies it to its own scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Everything except the API proxy, static assets and image optimisation.
      source: "/((?!api/|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|opengraph-image|icons/|brand/|robots.txt).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
