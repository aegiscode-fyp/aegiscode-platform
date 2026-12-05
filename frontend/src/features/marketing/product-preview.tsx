import { SeverityBadge, StatusBadge } from "@/features/findings/components/badges";
import type { FindingStatus, Severity } from "@/lib/api/types";
import { cn } from "@/lib/utils";

// Illustrative sample rows for the landing page; not real data.
const ROWS: { severity: Severity; type: string; where: string; status: FindingStatus; engines: string }[] = [
  { severity: "critical", type: "SQL injection", where: "CWE-89 · src/routes/users.ts:42", status: "confirmed", engines: "SAST DAST" },
  { severity: "high", type: "Server-side request forgery", where: "CWE-918 · src/routes/proxy.ts:17", status: "open", engines: "DAST" },
  { severity: "high", type: "Hardcoded secret", where: "CWE-798 · src/config/db.ts:8", status: "open", engines: "SAST" },
  { severity: "medium", type: "Open redirect", where: "CWE-601 · src/routes/auth.ts:96", status: "fixed", engines: "SAST" },
  { severity: "low", type: "Missing security headers", where: "CWE-693 · src/app.ts:12", status: "dismissed", engines: "DAST" },
];

const COUNTS: { label: string; value: string; className?: string }[] = [
  { label: "Open", value: "24" },
  { label: "Critical and high", value: "7", className: "text-sev-critical" },
  { label: "Fixed in 30 days", value: "31", className: "text-success" },
];

/** A static, scaled-down picture of the findings screen, built from the real components. */
export function ProductPreview() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04),0_12px_32px_-12px_rgb(0_0_0/0.18)] select-none dark:shadow-none"
    >
      <div className="flex items-center gap-2 border-b px-4 py-2.5 text-xs text-muted-foreground">
        <span className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
        </span>
        <span className="ml-2">shop-frontend</span>
        <span>/</span>
        <span className="text-foreground">Findings</span>
      </div>
      <div className="grid grid-cols-3 gap-px border-b bg-border">
        {COUNTS.map((c) => (
          <div key={c.label} className="bg-card px-4 py-3">
            <p className="text-[0.6875rem] text-muted-foreground">{c.label}</p>
            <p className={cn("text-xl font-semibold tabular-nums", c.className)}>{c.value}</p>
          </div>
        ))}
      </div>
      <ul className="divide-y text-sm">
        {ROWS.map((row) => (
          <li key={row.where} className="flex items-center gap-3 px-4 py-2.5">
            <SeverityBadge severity={row.severity} className="w-[4.5rem] justify-start" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{row.type}</p>
              <p className="truncate font-mono text-[0.6875rem] text-muted-foreground">{row.where}</p>
            </div>
            <span className="hidden font-mono text-[0.6875rem] text-muted-foreground sm:block">{row.engines}</span>
            <span className="w-24 shrink-0">
              <StatusBadge status={row.status} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
