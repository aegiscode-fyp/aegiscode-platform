import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { headers } from "next/headers";

import { Providers } from "./providers";
import "./globals.css";

const plexSans = IBM_Plex_Sans({ variable: "--font-plex-sans", subsets: ["latin"], weight: "variable", display: "swap" });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500"], display: "swap" });

const DESCRIPTION =
  "Zero-upload application security for JavaScript/TypeScript: SAST, DAST and IAST run on your machine, only findings, never code, reach the dashboard.";

// The page is rendered per request already (CSP nonce), so the link-preview image can use the
// address the site was actually reached at.
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  let metadataBase: URL | undefined;
  try {
    metadataBase = host && /^[a-z0-9.:-]+$/i.test(host) ? new URL(`${proto === "https" ? "https" : "http"}://${host}`) : undefined;
  } catch {
    metadataBase = undefined;
  }
  return {
    metadataBase,
    title: { default: "AegisCode", template: "%s · AegisCode" },
    description: DESCRIPTION,
    applicationName: "AegisCode",
    robots: { index: false, follow: false },
    openGraph: { type: "website", siteName: "AegisCode", title: "AegisCode", description: DESCRIPTION },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0e16" },
    { media: "(prefers-color-scheme: light)", color: "#fbfbfc" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Set by src/proxy.ts for every request; Next.js also applies it to its own scripts.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Providers nonce={nonce}>{children}</Providers>
      </body>
    </html>
  );
}
