"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api/client";
import { announceSignedOut } from "@/lib/auth-channel";
import type { components } from "@/lib/api/schema";

type S = components["schemas"];

export const authKeys = {
  me: ["auth", "me"] as const,
  providers: ["auth", "providers"] as const,
};

export function useMe({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: authKeys.me,
    queryFn: async () => (await unwrap(api.GET("/api/v1/auth/me"))).user,
    staleTime: 60_000,
    enabled,
  });
}

export function useProviders() {
  return useQuery({
    queryKey: authKeys.providers,
    queryFn: () => unwrap(api.GET("/api/v1/auth/providers")),
    staleTime: Infinity,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["LoginIn"]) => unwrap(api.POST("/api/v1/auth/login", { body })),
    onSuccess: (data) => {
      queryClient.clear();
      queryClient.setQueryData(authKeys.me, data.user);
    },
  });
}

/** Step 1: usually emails a code (no account yet); signs in at once only without email. */
export function useSignup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["SignupIn"]) => unwrap(api.POST("/api/v1/auth/signup", { body })),
    onSuccess: (data) => {
      if (data.status !== "signed_in" || !data.user) return;
      queryClient.clear();
      queryClient.setQueryData(authKeys.me, data.user);
    },
  });
}

/** Step 2: the emailed code creates the account and signs in. */
export function useVerifySignup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["SignupVerifyIn"]) => unwrap(api.POST("/api/v1/auth/signup/verify", { body })),
    onSuccess: (data) => {
      queryClient.clear();
      queryClient.setQueryData(authKeys.me, data.user);
    },
  });
}

export function useResendSignupCode() {
  return useMutation({
    mutationFn: (email: string) => unwrap(api.POST("/api/v1/auth/signup/resend", { body: { email } })),
  });
}

export function useLogout(redirectTo = "/login") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await api.POST("/api/v1/auth/logout");
    },
    onSettled: () => {
      queryClient.clear();
      announceSignedOut(); // other open tabs leave too
      // Deliberate full page load (not router.push): nothing from the previous session,
      // in any component or module, survives in memory after signing out.
      window.location.assign(redirectTo.startsWith("/login") ? redirectTo : "/login");
    },
  });
}

export function useAccountDeletionPlan(enabled: boolean) {
  return useQuery({
    queryKey: [...authKeys.me, "deletion"],
    queryFn: () => unwrap(api.GET("/api/v1/auth/me/deletion")),
    enabled,
    staleTime: 0,
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { confirmEmail: string; password?: string }) =>
      unwrap(api.DELETE("/api/v1/auth/me", { body })),
    onSuccess: () => {
      queryClient.clear();
      announceSignedOut(); // other open tabs leave too
      // Deliberate full page load, as on sign-out: nothing of the session survives in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login?account=deleted");
    },
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["ProfileUpdateIn"]) => unwrap(api.PATCH("/api/v1/auth/me", { body })),
    onSuccess: (data) => queryClient.setQueryData(authKeys.me, data.user),
  });
}

/** The only pages the browser may be sent to when linking an account (defence in depth). */
const OAUTH_AUTHORIZE_URLS = [
  "https://github.com/login/oauth/authorize?",
  "https://accounts.google.com/o/oauth2/v2/auth?",
];

/** Starts linking Google or GitHub; the browser then leaves for the provider's consent page. */
export function useLinkOAuth() {
  return useMutation({
    mutationFn: async (provider: "google" | "github") => {
      const { url } = await unwrap(api.POST("/api/v1/auth/{provider}/link", { params: { path: { provider } } }));
      if (!OAUTH_AUTHORIZE_URLS.some((prefix) => url.startsWith(prefix))) {
        throw new Error("Unexpected sign-in address.");
      }
      return url;
    },
    onSuccess: (url) => window.location.assign(url),
  });
}

export function useUnlinkOAuth() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (provider: "google" | "github") =>
      unwrap(api.POST("/api/v1/auth/{provider}/unlink", { params: { path: { provider } } })),
    onSuccess: (user) => queryClient.setQueryData(authKeys.me, user),
  });
}

export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["PasswordChangeIn"]) =>
      unwrap(api.POST("/api/v1/auth/password", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.me }),
  });
}

// ---------------------------------------------------------------- emailed links
export function useVerifyEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      unwrap(api.POST("/api/v1/auth/email/verify", { body: { token } })),
    // Refetch rather than set: the browser that opened the link may be signed in as someone else.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.me }),
  });
}

export function useResendVerification() {
  return useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/email/resend")),
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (body: S["ForgotPasswordIn"]) =>
      unwrap(api.POST("/api/v1/auth/password/forgot", { body })),
  });
}

export function useResetPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: S["ResetPasswordIn"]) =>
      unwrap(api.POST("/api/v1/auth/password/reset", { body })),
    // Every session was signed out by the reset: drop whatever this tab had cached.
    onSuccess: () => queryClient.clear(),
  });
}

/** Only relative in-app paths are accepted as a post-login destination (no open redirect). */
export function safeNextPath(value: string | null | undefined): string {
  if (value && /^\/(?![/\\])[A-Za-z0-9/_\-.?=&%]{0,200}$/.test(value)) return value;
  return "/orgs";
}
