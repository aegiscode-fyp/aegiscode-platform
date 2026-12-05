import { apiGetWithCsrf } from "@/lib/api/client";
import { FINDING_STATUSES } from "@/lib/api/types";

import type { FindingFilters } from "@/features/findings/api";
import type { ComplianceStandard } from "./api";

export type ExportFormat = "pdf" | "json";

export const EXPORT_FAILED = "The report could not be generated. Try again.";

const EXPECTED_TYPE: Record<ExportFormat, string> = {
  pdf: "application/pdf",
  json: "application/json",
};
const SAFE_FILENAME = /^[A-Za-z0-9._-]{1,120}$/;

export type ExportOptions = {
  standard?: ComplianceStandard;
  filters?: Pick<FindingFilters, "severity" | "status" | "engine" | "owasp" | "owaspEdition"> &
    Partial<Pick<FindingFilters, "type" | "cwe" | "q" | "scan">>;
};

export function exportQuery(format: ExportFormat, { standard, filters }: ExportOptions = {}): URLSearchParams {
  const query = new URLSearchParams({ format });
  if (standard) query.set("standard", standard);
  if (filters) {
    filters.severity.forEach((v) => query.append("severity", v));
    // An empty status choice means "all statuses" on the findings screen.
    (filters.status.length ? filters.status : FINDING_STATUSES).forEach((v) => query.append("status", v));
    filters.engine.forEach((v) => query.append("engine", v));
    filters.owasp.forEach((v) => query.append("owasp", v));
    query.set("owaspEdition", filters.owaspEdition);
    filters.type?.forEach((v) => query.append("type", v));
    filters.cwe?.forEach((v) => query.append("cwe", v));
    if (filters.q?.trim()) query.set("q", filters.q.trim());
    if (filters.scan) query.set("scan", filters.scan);
  }
  return query;
}

/** The file name from Content-Disposition, if it is a plain safe name (else a fallback). */
export function filenameFrom(header: string | null, format: ExportFormat): string {
  const name = /filename="([^"]+)"/.exec(header ?? "")?.[1];
  return name && SAFE_FILENAME.test(name) && name.endsWith(`.${format}`) ? name : `aegiscode-report.${format}`;
}

/**
 * Download the report (FR-27). The whole file is received and checked before anything is saved:
 * on any failure this throws and no file is created (UC-07 E5).
 */
export async function downloadReport(projectId: string, format: ExportFormat, options: ExportOptions = {}) {
  if (!/^[a-f0-9]{24}$/.test(projectId)) throw new Error(EXPORT_FAILED);
  const response = await apiGetWithCsrf(
    `/api/v1/projects/${projectId}/reports/export?${exportQuery(format, options).toString()}`,
  );
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith(EXPECTED_TYPE[format])) {
    throw new Error(EXPORT_FAILED);
  }
  const blob = await response.blob(); // the complete file only
  if (blob.size === 0) throw new Error(EXPORT_FAILED);
  if (format === "pdf" && (await blob.slice(0, 5).text()) !== "%PDF-") throw new Error(EXPORT_FAILED);

  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: filenameFrom(response.headers.get("Content-Disposition"), format),
    rel: "noopener",
  });
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
