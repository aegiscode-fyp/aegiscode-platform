"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { OwaspEdition } from "@/features/findings/owasp";
import { reportKeys } from "@/features/reports/api";
import { api, unwrap } from "@/lib/api/client";
import type { Engine, FindingStatus, Severity } from "@/lib/api/types";

export interface FindingFilters {
  severity: Severity[];
  status: FindingStatus[];
  engine: Engine[];
  owasp: string[];
  owaspEdition: OwaspEdition;
  type: string[];
  cwe: string[];
  /** Text searched in the file path and endpoint. */
  q: string;
  /** Only the findings this scan reported (a link from the scan history). */
  scan: string | null;
  sort: "severity" | "lastSeen" | "firstSeen";
  page: number;
  pageSize: number;
}

export const findingKeys = {
  list: (projectId: string, filters: FindingFilters) =>
    ["projects", projectId, "findings", filters] as const,
  all: (projectId: string) => ["projects", projectId, "findings"] as const,
  detail: (projectId: string, findingId: string) =>
    ["projects", projectId, "findings", "detail", findingId] as const,
  facets: (projectId: string) => ["projects", projectId, "findings", "facets"] as const,
  scans: (projectId: string, page: number, pageSize = 20) =>
    ["projects", projectId, "scans", page, pageSize] as const,
  compare: (projectId: string, from: string, to: string) =>
    ["projects", projectId, "scans", "compare", from, to] as const,
};

export function useFindings(projectId: string, filters: FindingFilters) {
  return useQuery({
    queryKey: findingKeys.list(projectId, filters),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/projects/{project_id}/findings", {
          params: {
            path: { project_id: projectId },
            query: {
              severity: filters.severity.length ? filters.severity : undefined,
              status: filters.status.length ? filters.status : undefined,
              engine: filters.engine.length ? filters.engine : undefined,
              owasp: filters.owasp.length ? filters.owasp : undefined,
              owaspEdition: filters.owaspEdition,
              type: filters.type.length ? filters.type : undefined,
              cwe: filters.cwe.length ? filters.cwe : undefined,
              q: filters.q || undefined,
              scan: filters.scan ?? undefined,
              sort: filters.sort,
              page: filters.page,
              pageSize: filters.pageSize,
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

export function useFinding(projectId: string, findingId: string | null) {
  return useQuery({
    queryKey: findingKeys.detail(projectId, findingId ?? ""),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/projects/{project_id}/findings/{finding_id}", {
          params: { path: { project_id: projectId, finding_id: findingId ?? "" } },
        }),
      ),
    enabled: findingId !== null,
  });
}

export function useChangeFindingStatus(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      findingId,
      status,
      note,
    }: {
      findingId: string;
      status: FindingStatus;
      note?: string;
    }) =>
      unwrap(
        api.PATCH("/api/v1/projects/{project_id}/findings/{finding_id}/status", {
          params: { path: { project_id: projectId, finding_id: findingId } },
          body: { status, note: note || null },
        }),
      ),
    onSuccess: (finding) => {
      queryClient.setQueryData(findingKeys.detail(projectId, finding.id), finding);
      void queryClient.invalidateQueries({ queryKey: findingKeys.all(projectId) });
      void queryClient.invalidateQueries({ queryKey: reportKeys.all(projectId) }); // charts update too
    },
  });
}

/** One status for many findings at once (admins; at most 100 per call). */
export function useChangeFindingsStatus(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, status }: { ids: string[]; status: FindingStatus }) =>
      unwrap(
        api.PATCH("/api/v1/projects/{project_id}/findings/status", {
          params: { path: { project_id: projectId } },
          body: { ids, status, note: null },
        }),
      ),
    onSettled: () => {
      // Every list, detail panel and chart of the project may have changed.
      void queryClient.invalidateQueries({ queryKey: findingKeys.all(projectId) });
      void queryClient.invalidateQueries({ queryKey: reportKeys.all(projectId) });
    },
  });
}

export function useScans(projectId: string, page: number, pageSize = 20) {
  return useQuery({
    queryKey: findingKeys.scans(projectId, page, pageSize),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/projects/{project_id}/scans", {
          params: { path: { project_id: projectId }, query: { page, pageSize } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

export function useFindingFacets(projectId: string) {
  return useQuery({
    queryKey: findingKeys.facets(projectId),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/projects/{project_id}/findings/facets", {
          params: { path: { project_id: projectId } },
        }),
      ),
    staleTime: 60_000,
  });
}

export function useScanComparison(projectId: string, from: string | null, to: string | null) {
  return useQuery({
    queryKey: findingKeys.compare(projectId, from ?? "", to ?? ""),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/projects/{project_id}/scans/compare", {
          params: { path: { project_id: projectId }, query: { from: from ?? "", to: to ?? "" } },
        }),
      ),
    enabled: from !== null && to !== null && from !== to,
    placeholderData: keepPreviousData,
  });
}
