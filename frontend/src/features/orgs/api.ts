"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";

type S = components["schemas"];

export const orgKeys = {
  all: ["orgs"] as const,
  detail: (orgId: string) => ["orgs", orgId] as const,
  members: (orgId: string) => ["orgs", orgId, "members"] as const,
  projects: (orgId: string) => ["orgs", orgId, "projects"] as const,
};

export function useOrganizations() {
  return useQuery({
    queryKey: orgKeys.all,
    queryFn: () => unwrap(api.GET("/api/v1/orgs")),
  });
}

export function useOrganization(orgId: string | undefined) {
  return useQuery({
    queryKey: orgKeys.detail(orgId ?? ""),
    queryFn: () =>
      unwrap(api.GET("/api/v1/orgs/{org_id}", { params: { path: { org_id: orgId ?? "" } } })),
    enabled: !!orgId,
  });
}

export function useCreateOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["OrganizationCreateIn"]) => unwrap(api.POST("/api/v1/orgs", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orgKeys.all }),
  });
}

export function useRenameOrganization(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["OrganizationUpdateIn"]) =>
      unwrap(api.PATCH("/api/v1/orgs/{org_id}", { params: { path: { org_id: orgId } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orgKeys.all }),
  });
}

export function useDeleteOrganization(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (confirmName: string) =>
      unwrap(api.DELETE("/api/v1/orgs/{org_id}", { params: { path: { org_id: orgId } }, body: { confirmName } })),
    onSuccess: () => {
      // The page navigates away: drop everything cached for the organization that is gone.
      queryClient.removeQueries({ queryKey: orgKeys.detail(orgId) });
      void queryClient.invalidateQueries({ queryKey: orgKeys.all, exact: true });
    },
  });
}

// ------------------------------------------------------------------ members
export function useMembers(orgId: string) {
  return useQuery({
    queryKey: orgKeys.members(orgId),
    queryFn: () =>
      unwrap(api.GET("/api/v1/orgs/{org_id}/members", { params: { path: { org_id: orgId } } })),
  });
}

export function useAddMember(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["MemberAddIn"]) =>
      unwrap(
        api.POST("/api/v1/orgs/{org_id}/members", { params: { path: { org_id: orgId } }, body }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orgKeys.detail(orgId) }),
  });
}

export function useChangeMemberRole(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: S["Role"] }) =>
      unwrap(
        api.PATCH("/api/v1/orgs/{org_id}/members/{user_id}", {
          params: { path: { org_id: orgId, user_id: userId } },
          body: { role },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orgKeys.detail(orgId) }),
  });
}

export function useRemoveMember(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(
        api.DELETE("/api/v1/orgs/{org_id}/members/{user_id}", {
          params: { path: { org_id: orgId, user_id: userId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orgKeys.all }),
  });
}
