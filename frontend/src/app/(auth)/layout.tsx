import { FingerprintIcon, KeyRoundIcon, ShieldCheckIcon } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { DotPattern } from "@/components/ui/dot-pattern";
import { cn } from "@/lib/utils";

const POINTS = [
  {
    icon: ShieldCheckIcon,
    title: "Zero-upload by design",
    text: "Your source code never leaves your machine. Only findings and where they are get sent.",
  },
  {
    icon: FingerprintIcon,
    title: "Fingerprinted findings",
    text: "Track each issue across scans: new, fixed and reopened, mapped to OWASP Top 10.",
  },
  {
    icon: KeyRoundIcon,
    title: "Write-only project keys",
    text: "Scanner keys can submit results and nothing else. Your team sees them by role.",
  },
];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r bg-card lg:flex lg:flex-col lg:justify-between lg:p-10">
        <DotPattern
          width={22}
          height={22}
          cr={1}
          className={cn(
            "text-primary/25",
            "[mask-image:radial-gradient(ellipse_at_top_left,white,transparent_70%)]",
          )}
        />
        <div className="pointer-events-none absolute -bottom-32 -left-24 size-[28rem] rounded-full bg-primary/10 blur-3xl" />
        <Logo className="relative z-10" />
        <div className="relative z-10 max-w-md space-y-8">
          <div className="space-y-3">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              Application security console
            </p>
            <h2 className="text-3xl font-semibold leading-tight tracking-tight">
              See every vulnerability in your JavaScript apps, without sharing a line of code.
            </h2>
          </div>
          <ul className="space-y-5">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background/60 text-primary">
                  <Icon className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="text-sm text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative z-10 font-mono text-xs text-muted-foreground">SAST · DAST · IAST</p>
      </aside>

      <main className="flex flex-col">
        <div className="flex items-center justify-between p-4 lg:justify-end">
          <Logo className="lg:hidden" />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}
