import { ArrowUpRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { SEVERITY_DOT } from "@/features/findings/components/badges";
import { SEVERITIES, type Severity } from "@/lib/api/types";
import { cn } from "@/lib/utils";

/** One row of figures in a single bordered panel, each cell a link to the list behind it. */
export function MetricGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        // gap-px over a border-coloured background draws the dividers at every breakpoint.
        "grid gap-px overflow-hidden rounded-lg border bg-border shadow-xs dark:shadow-none sm:grid-cols-2 lg:grid-cols-4 [&>*]:bg-card",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Metric({
  label,
  value,
  hint,
  href,
  tone,
}: {
  label: string;
  value: number;
  hint?: ReactNode;
  href: string;
  /** Colours the figure only when it needs attention (a non-zero critical count, say). */
  tone?: "critical" | "success";
}) {
  return (
    <Link
      href={href}
      className="group relative flex flex-col gap-1 p-5 outline-none transition-colors hover:bg-[color-mix(in_oklch,var(--card),var(--foreground)_2.5%)]! focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="flex items-center justify-between text-[0.8125rem] font-medium text-muted-foreground">
        {label}
        <ArrowUpRightIcon
          className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          aria-hidden="true"
        />
      </span>
      <span
        className={cn(
          "text-[1.75rem] leading-9 font-semibold tracking-tight tabular-nums",
          tone === "critical" && value > 0 && "text-sev-critical",
          tone === "success" && value > 0 && "text-success",
        )}
      >
        {value.toLocaleString()}
      </span>
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </Link>
  );
}

const LABEL: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Info",
};

/** Open findings as one stacked bar with a legend; each legend entry filters the findings list. */
export function SeverityBar({ counts, findingsHref }: { counts: Record<string, number>; findingsHref: string }) {
  const total = SEVERITIES.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
  return (
    <div className="space-y-3">
      <div
        className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={
          total
            ? SEVERITIES.map((s) => `${counts[s] ?? 0} ${LABEL[s].toLowerCase()}`).join(", ")
            : "No open findings"
        }
      >
        {total
          ? SEVERITIES.filter((s) => (counts[s] ?? 0) > 0).map((s) => (
              <div
                key={s}
                className={cn("h-full first:rounded-l-full last:rounded-r-full", SEVERITY_DOT[s])}
                style={{ width: `${((counts[s] ?? 0) / total) * 100}%` }}
              />
            ))
          : null}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[0.8125rem]">
        {SEVERITIES.map((s) => (
          <li key={s}>
            <Link
              href={`${findingsHref}?severity=${s}`}
              className="inline-flex items-center gap-1.5 rounded text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className={cn("size-2 rounded-[3px]", SEVERITY_DOT[s])} aria-hidden="true" />
              {LABEL[s]}
              <span className="font-medium text-foreground tabular-nums">{counts[s] ?? 0}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
