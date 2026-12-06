"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { orgKeys } from "@/features/orgs/api";
import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";

type S = components["schemas"];

export const invitationKeys = {
  forOrg: (orgId: string) => ["orgs", orgId, "invitations"] as const,
  preview: (token: string) => ["invitation-preview", token] as const,
  mine: ["invitations", "mine"] as const,
};

export function useInvitations(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: invitationKeys.forOrg(orgId),
    queryFn: () =>
      unwrap(api.GET("/api/v1/orgs/{org_id}/invitations", { params: { path: { org_id: orgId } } })),
    enabled,
  });
}

export type MemberCandidate = S["MemberCandidateOut"];

/** Accounts matching what the admin typed (2+ characters), for the "add member" dropdown. */
export function useMemberSearch(orgId: string, query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ["orgs", orgId, "member-search", q] as const,
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/orgs/{org_id}/member-search", {
          params: { path: { org_id: orgId }, query: { q } },
        }),
      ),
    enabled: q.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useInvite(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["InvitationCreateIn"]) =>
      unwrap(
        api.POST("/api/v1/orgs/{org_id}/invitations", { params: { path: { org_id: orgId } }, body }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invitationKeys.forOrg(orgId) });
      void queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "member-search"] });
    },
  });
}

export function useRevokeInvitation(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      unwrap(
        api.DELETE("/api/v1/orgs/{org_id}/invitations/{invitation_id}", {
          params: { path: { org_id: orgId, invitation_id: invitationId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitationKeys.forOrg(orgId) }),
  });
}

export function useInvitationPreview(token: string | null | undefined) {
  return useQuery({
    queryKey: invitationKeys.preview(token ?? ""),
    queryFn: () => unwrap(api.POST("/api/v1/invitations/lookup", { body: { token: token ?? "" } })),
    enabled: !!token,
    staleTime: Infinity,
  });
}

export function useAcceptInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      unwrap(api.POST("/api/v1/invitations/accept", { body: { token } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orgKeys.all }),
  });
}

/** Decline with the emailed link (no account needed). */
export function useDeclineInvitation() {
  return useMutation({
    mutationFn: (token: string) => unwrap(api.POST("/api/v1/invitations/decline", { body: { token } })),
  });
}

/** Open invitations to the signed-in person's verified address (GitHub-style, in the app). */
export function useMyInvitations() {
  return useQuery({
    queryKey: invitationKeys.mine,
    queryFn: () => unwrap(api.GET("/api/v1/invitations/mine")),
  });
}

export function useAnswerMyInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, answer }: { id: string; answer: "accept" | "decline" }) => {
      const params = { params: { path: { invitation_id: id } } };
      if (answer === "accept") {
        return unwrap(api.POST("/api/v1/invitations/{invitation_id}/accept", params));
      }
      await unwrap(api.POST("/api/v1/invitations/{invitation_id}/decline", params));
      return null;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invitationKeys.mine });
      void queryClient.invalidateQueries({ queryKey: orgKeys.all });
    },
  });
}
