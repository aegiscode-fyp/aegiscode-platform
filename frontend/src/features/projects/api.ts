"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { orgKeys } from "@/features/orgs/api";
import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";

type S = components["schemas"];

export const projectKeys = {
  detail: (projectId: string) => ["projects", projectId] as const,
  apiKey: (projectId: string) => ["projects", projectId, "api-key"] as const,
};

const path = (projectId: string) => ({ params: { path: { project_id: projectId } } });

export function useProjects(orgId: string) {
  return useQuery({
    queryKey: orgKeys.projects(orgId),
    queryFn: () =>
      unwrap(api.GET("/api/v1/orgs/{org_id}/projects", { params: { path: { org_id: orgId } } })),
    enabled: !!orgId,
  });
}

export function useProject(projectId: string | undefined) {
  return useQuery({
    queryKey: projectKeys.detail(projectId ?? ""),
    queryFn: () => unwrap(api.GET("/api/v1/projects/{project_id}", path(projectId ?? ""))),
    enabled: !!projectId,
  });
}

export function useCreateProject(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["ProjectCreateIn"]) =>
      unwrap(
        api.POST("/api/v1/orgs/{org_id}/projects", { params: { path: { org_id: orgId } }, body }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orgKeys.all }),
  });
}

export function useUpdateProject(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["ProjectUpdateIn"]) =>
      unwrap(api.PATCH("/api/v1/projects/{project_id}", { ...path(projectId), body })),
    onSuccess: (project) => {
      queryClient.setQueryData(projectKeys.detail(projectId), project);
      void queryClient.invalidateQueries({ queryKey: orgKeys.all });
    },
  });
}

/** Deletes the project and all its data; the server checks the typed name too. */
export function useDeleteProject(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (confirmName: string) =>
      unwrap(api.DELETE("/api/v1/projects/{project_id}", { ...path(projectId), body: { confirmName } })),
    onSuccess: () => {
      // The page navigates away; stop in-flight requests for a project that no longer exists.
      // Its cached data expires on its own (a later visit gets "not found" from the API).
      void queryClient.cancelQueries({ queryKey: projectKeys.detail(projectId) });
      void queryClient.invalidateQueries({ queryKey: orgKeys.all });
    },
  });
}

// ------------------------------------------------------------------ API key
export function useApiKeyStatus(projectId: string) {
  return useQuery({
    queryKey: projectKeys.apiKey(projectId),
    queryFn: () => unwrap(api.GET("/api/v1/projects/{project_id}/api-key", path(projectId))),
  });
}

export function useGenerateApiKey(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/projects/{project_id}/api-key", path(projectId))),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.apiKey(projectId) });
      void queryClient.invalidateQueries({ queryKey: projectKeys.detail(projectId) });
    },
  });
}

export function useRevokeApiKey(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE("/api/v1/projects/{project_id}/api-key", path(projectId))),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.apiKey(projectId) });
      void queryClient.invalidateQueries({ queryKey: projectKeys.detail(projectId) });
    },
  });
}
