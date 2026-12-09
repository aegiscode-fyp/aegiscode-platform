import Link from "next/link";

import { SearchIllustration } from "@/components/brand/illustrations";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <SearchIllustration code="404" className="h-36" label="Page not found" />
      <h1 className="text-2xl font-semibold tracking-tight">This page does not exist</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Check the address, or head back to your organizations.
      </p>
      <Button asChild>
        <Link href="/orgs">Go to dashboard</Link>
      </Button>
    </main>
  );
}
