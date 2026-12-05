"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { authKeys } from "@/features/auth/api";
import { ApiError, onSessionExpired } from "@/lib/api/client";
import { onSignedOutElsewhere } from "@/lib/auth-channel";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // Never retry auth/permission/not-found errors; retry transient ones twice.
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status < 500) && failureCount < 2,
      },
      mutations: { retry: false },
    },
    queryCache: new QueryCache(),
    mutationCache: new MutationCache(),
  });
}

function SessionWatcher({ client }: { client: QueryClient }) {
  const router = useRouter();
  useEffect(
    () =>
      onSessionExpired(() => {
        client.clear(); // drop every cached response of the previous session
        const next = `${window.location.pathname}${window.location.search}`;
        router.replace(`/login?next=${encodeURIComponent(next)}&expired=1`);
      }),
    [client, router],
  );
  useEffect(
    () =>
      onSignedOutElsewhere(() => {
        // Only a tab that is signed in has anything to leave; sign-in pages stay as they are.
        if (client.getQueryData(authKeys.me) === undefined) return;
        client.clear();
        // A full page load on purpose, as in useLogout: nothing of the session stays in memory.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/login");
      }),
    [client],
  );
  return null;
}

export function Providers({ children, nonce }: { children: ReactNode; nonce?: string }) {
  const [queryClient] = useState(makeQueryClient);
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={200}>
          <SessionWatcher client={queryClient} />
          {children}
          <Toaster richColors closeButton position="top-right" />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
