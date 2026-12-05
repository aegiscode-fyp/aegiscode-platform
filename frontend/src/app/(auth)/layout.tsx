import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ProductPreview } from "@/features/marketing/product-preview";

const FACTS = ["Code stays on your machine", "OWASP Top 10 mapping", "Write-only scanner keys"];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <main className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-[22rem] [&_[data-slot=button]]:h-10 [&_input]:h-10">{children}</div>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          By continuing you agree to the{" "}
          <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
            Privacy policy
          </Link>
          .
        </p>
      </main>

      <aside className="relative hidden overflow-hidden border-l bg-sidebar lg:flex lg:flex-col lg:justify-center lg:gap-10 lg:px-12 xl:px-16">
        <div className="space-y-3">
          <h2 className="max-w-lg text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">
            Security findings, without sharing your source code.
          </h2>
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
            {FACTS.map((fact) => (
              <li key={fact} className="flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                {fact}
              </li>
            ))}
          </ul>
        </div>
        {/* Bleeds off the right edge, like a window peeking in. */}
        <div className="-mr-24 xl:-mr-32">
          <ProductPreview />
        </div>
      </aside>
    </div>
  );
}
