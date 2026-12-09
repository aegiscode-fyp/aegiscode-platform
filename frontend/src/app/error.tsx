"use client";

import { ErrorIllustration } from "@/components/brand/illustrations";
import { Button } from "@/components/ui/button";

/** Catches rendering errors. Never shows error details (they may contain internals). */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <ErrorIllustration className="h-36" />
      <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        An unexpected error occurred. Try again, or reload the page.
      </p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
