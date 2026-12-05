import type { Finding } from "@/lib/api/types";

export const OWASP_EDITIONS = ["2021", "2025"] as const;
export type OwaspEdition = (typeof OWASP_EDITIONS)[number];

/** The finding's OWASP Top 10 category id ("A05") and label in one edition. */
export function owaspOf(finding: Finding, edition: OwaspEdition) {
  return edition === "2025"
    ? { category: finding.owaspCategory2025, label: finding.owaspLabel2025 }
    : { category: finding.owaspCategory, label: finding.owaspLabel };
}

/** A strict-mode scanner sends paths as sha256:<hex> instead of the real path. */
export function isHashed(value: string | null | undefined): boolean {
  return value?.startsWith("sha256:") ?? false;
}

/** "src/routes/users.js:42", "/products · search", or null when no location was sent. */
export function formatLocation(location: Finding["location"]): string | null {
  if (!location) return null;
  const parts: string[] = [];
  if (location.file) {
    const file = isHashed(location.file) ? "hidden path" : location.file;
    parts.push(location.line ? `${file}:${location.line}` : file);
  }
  if (location.endpoint) {
    const endpoint = isHashed(location.endpoint) ? "hidden endpoint" : location.endpoint;
    parts.push(location.param ? `${endpoint} · ${location.param}` : endpoint);
  }
  return parts.length ? parts.join("  ·  ") : null;
}
