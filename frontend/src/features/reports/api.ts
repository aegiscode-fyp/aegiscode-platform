"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";

type S = components["schemas"];
export type ReportSummary = S["SummaryOut"];
export type Trends = S["TrendsOut"];
export type TrendRange = S["TrendRange"];
export type Compliance = S["ComplianceOut"];
export type ComplianceStandard = S["ComplianceStandard"];
export type ExportRecord = S["ExportRecordOut"];

export const reportKeys = {
  /** Everything a finding change can affect: invalidate this after a status change. */
  all: (projectId: string) => ["projects", projectId, "reports"] as const,
  summary: (projectId: string) => ["projects", projectId, "reports", "summary"] as const,
  trends: (projectId: string, range: TrendRange) => ["projects", projectId, "reports", "trends", range] as const,
  compliance: (projectId: string, standard: ComplianceStandard) =>
    ["projects", projectId, "reports", "compliance", standard] as const,
  exports: (projectId: string) => ["projects", projectId, "reports", "exports"] as const,
};

const path = (projectId: string) => ({ project_id: projectId });

export function useReportSummary(projectId: string) {
  return useQuery({
    queryKey: reportKeys.summary(projectId),
    queryFn: () =>
      unwrap(api.GET("/api/v1/projects/{project_id}/reports/summary", { params: { path: path(projectId) } })),
    staleTime: 30_000,
  });
}

export function useTrends(projectId: string, range: TrendRange, enabled = true) {
  return useQuery({
    queryKey: reportKeys.trends(projectId, range),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/projects/{project_id}/reports/trends", {
          params: { path: path(projectId), query: { range, bucket: "day" } },
        }),
      ),
    staleTime: 60_000,
    placeholderData: keepPreviousData, // switching the range keeps the old chart until the new one loads
    enabled,
  });
}

export function useCompliance(projectId: string, standard: ComplianceStandard) {
  return useQuery({
    queryKey: reportKeys.compliance(projectId, standard),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/projects/{project_id}/reports/compliance", {
          params: { path: path(projectId), query: { standard } },
        }),
      ),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useRecentExports(projectId: string) {
  return useQuery({
    queryKey: reportKeys.exports(projectId),
    queryFn: () =>
      unwrap(api.GET("/api/v1/projects/{project_id}/reports/exports", { params: { path: path(projectId) } })),
    staleTime: 30_000,
  });
}
