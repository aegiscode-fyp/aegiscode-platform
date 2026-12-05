"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";

export type AuditAction = components["schemas"]["AuditAction"];
export type AuditEvent = components["schemas"]["AuditEventOut"];

export const AUDIT_PAGE_SIZE = 50;

export const auditKeys = {
  list: (orgId: string, actions: AuditAction[], page: number) =>
    ["orgs", orgId, "audit-log", actions, page] as const,
};

/** Organization admins only (the API answers 403 to everyone else). */
export function useAuditLog(orgId: string, actions: AuditAction[], page: number, enabled = true) {
  return useQuery({
    queryKey: auditKeys.list(orgId, actions, page),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/orgs/{org_id}/audit-log", {
          params: {
            path: { org_id: orgId },
            query: { action: actions.length ? actions : undefined, page, pageSize: AUDIT_PAGE_SIZE },
          },
        }),
      ),
    placeholderData: keepPreviousData,
    enabled,
  });
}
