import { Instrument_Serif, JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";

// Typography used only on the public landing page; the signed-in app keeps IBM Plex.
// Self-hosted by next/font, so the strict CSP (font-src 'self') keeps working.

/** Editorial serif for the big headlines. */
export const displayFont = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-landing-display",
  display: "swap",
});

/** Newspaper grotesk for body text and UI on the landing page. */
export const landingSans = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-landing-sans",
  display: "swap",
});

/** Monospace, only for code and payloads. */
export const landingMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-landing-mono",
  display: "swap",
});

export const landingFontVariables = [displayFont.variable, landingSans.variable, landingMono.variable].join(" ");
