import { FileDownIcon, HistoryIcon, KeyRoundIcon, ListChecksIcon, UsersIcon } from "lucide-react";

import { CorrelationDemo } from "@/features/marketing/correlation-demo";
import { cn } from "@/lib/utils";

// "Product" section: what the platform does after the scan, each card with a small real example.

function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-2xl border bg-card p-6 transition-[border-color,translate,box-shadow] duration-500 ease-out hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-[0_18px_40px_-24px_rgb(0_0_0/0.35)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

function CardTitle({
  icon: Icon,
  title,
  text,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
}) {
  return (
    <div>
      <div className="flex size-9 items-center justify-center rounded-lg border bg-background text-primary transition-[border-color,scale] duration-500 ease-out group-hover:scale-105 group-hover:border-primary/40">
        <Icon className="size-4.5" />
      </div>
      <h3 className="mt-4 text-lg font-medium">{title}</h3>
      <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted-foreground">{text}</p>
    </div>
  );
}

export function Bento() {
  return (
    <div className="grid gap-4 md:grid-cols-6">
      <Card className="reveal md:col-span-4 md:row-span-2">
        <h3 className="text-lg font-medium">Two engines, one finding</h3>
        <p className="mt-1.5 max-w-lg text-[0.9375rem] leading-relaxed text-muted-foreground">
          When SAST and DAST point at the same bug, they become one finding with both locations and a higher
          confidence. Rule-based, no machine learning.
        </p>
        <div className="mt-6">
          <CorrelationDemo />
        </div>
      </Card>

      <Card className="reveal reveal-d1 md:col-span-2">
        <CardTitle icon={ListChecksIcon} title="OWASP 2021 and 2025" text="Every finding is mapped to both editions from its CWE." />
        <div className="mt-4 space-y-1.5 font-mono text-xs">
          {[
            ["CWE-89", "A03:2021", "A05:2025"],
            ["CWE-79", "A03:2021", "A05:2025"],
            ["CWE-798", "A07:2021", "A07:2025"],
          ].map(([cwe, a, b]) => (
            <div key={cwe} className="flex items-center justify-between rounded-md bg-muted/60 px-2.5 py-1.5">
              <span className="text-foreground">{cwe}</span>
              <span className="text-muted-foreground">
                {a} · {b}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="reveal reveal-d2 md:col-span-2">
        <CardTitle icon={HistoryIcon} title="Findings with memory" text="Each scan updates history on its own: new, fixed, reopened." />
        <ol className="mt-4 flex items-center gap-2 text-xs">
          <li className="rounded-full bg-sev-high/12 px-2.5 py-1 text-foreground">open</li>
          <li aria-hidden="true" className="text-muted-foreground">→</li>
          <li className="rounded-full bg-success/15 px-2.5 py-1 text-foreground">fixed</li>
          <li aria-hidden="true" className="text-muted-foreground">→</li>
          <li className="rounded-full bg-sev-critical/12 px-2.5 py-1 text-foreground">reopened</li>
        </ol>
      </Card>

      <Card className="reveal reveal-d3 md:col-span-2">
        <CardTitle icon={KeyRoundIcon} title="Write-only keys" text="One key per project, shown once, stored as a hash. It cannot read a finding." />
        <p className="mt-4 rounded-md bg-muted/60 px-2.5 py-1.5 font-mono text-xs text-muted-foreground">
          aegis_k3j9x2ab_<span className="tracking-widest">••••••••••••</span>
        </p>
      </Card>

      <Card className="reveal reveal-d4 md:col-span-2">
        <CardTitle icon={UsersIcon} title="Admins and viewers" text="Admins triage and manage keys. Viewers follow along. Each team's data stays its own." />
      </Card>

      <Card className="reveal reveal-d5 md:col-span-2">
        <CardTitle icon={FileDownIcon} title="Reports to hand over" text="Severity breakdown, trends and OWASP mapping, exported as PDF or JSON." />
      </Card>
    </div>
  );
}
