import type { NextConfig } from "next";

const backendUrl = process.env.BACKEND_URL ?? "http://127.0.0.1:8010";
const isProduction = process.env.NODE_ENV === "production";

// Headers that never change per request. The Content-Security-Policy needs a fresh nonce for
// every request, so it is set in src/proxy.ts instead.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  // A strict nonce-based CSP needs every page rendered per request, so Cache Components /
  // partial prerendering (static shells without a nonce) are intentionally not enabled.
  poweredByHeader: false,
  // Development-only badge; keep it away from the sidebar toggle in the top-left corner.
  devIndicators: { position: "bottom-right" },
  reactStrictMode: true,
  output: "standalone",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // The dashboard and the API share one origin: the browser only ever talks to Next.js,
  // which forwards /api/* to FastAPI. Cookies stay first-party and no CORS is needed.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
};

export default nextConfig;
