import {
  CheckCircle2Icon,
  CircleDotIcon,
  EyeOffIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Engine, FindingStatus, Severity } from "@/lib/api/types";
import { cn } from "@/lib/utils";

// Text stays near the foreground colour so yellow/orange labels keep their contrast; the
// colour lives in the dot, the tint and the ring.
const SEVERITY_STYLES: Record<Severity, string> = {
  critical:
    "bg-sev-critical/12 ring-sev-critical/35 text-[color-mix(in_oklch,var(--sev-critical),var(--foreground)_30%)]",
  high: "bg-sev-high/12 ring-sev-high/35 text-[color-mix(in_oklch,var(--sev-high),var(--foreground)_40%)]",
  medium: "bg-sev-medium/12 ring-sev-medium/40 text-foreground/85",
  low: "bg-sev-low/10 ring-sev-low/30 text-foreground/80",
  info: "bg-muted ring-border text-muted-foreground",
};

export const SEVERITY_DOT: Record<Severity, string> = {
  critical: "bg-sev-critical",
  high: "bg-sev-high",
  medium: "bg-sev-medium",
  low: "bg-sev-low",
  info: "bg-sev-info",
};

export function SeverityBadge({
  severity,
  className,
}: {
  severity: Severity;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-5 border-0 font-medium capitalize ring-1 ring-inset",
        SEVERITY_STYLES[severity],
        className,
      )}
    >
      <span
        className={cn("size-1.5 rounded-full", SEVERITY_DOT[severity])}
        aria-hidden="true"
      />
      {severity}
    </Badge>
  );
}

const STATUS_META: Record<
  FindingStatus,
  { label: string; icon: typeof CircleDotIcon; className: string }
> = {
  open: {
    label: "Open",
    icon: CircleDotIcon,
    className: "text-foreground/80 [&>svg]:text-sev-high",
  },
  confirmed: {
    label: "Confirmed",
    icon: ShieldAlertIcon,
    className: "text-foreground/80 [&>svg]:text-sev-critical",
  },
  dismissed: {
    label: "Dismissed",
    icon: EyeOffIcon,
    className: "text-muted-foreground",
  },
  fixed: {
    label: "Fixed",
    icon: CheckCircle2Icon,
    className: "text-foreground/80 [&>svg]:text-success",
  },
};

export function StatusBadge({ status }: { status: FindingStatus }) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-sm", meta.className)}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function statusLabel(status: FindingStatus): string {
  return STATUS_META[status].label;
}

export function EngineBadges({
  engines,
  incomplete = [],
}: {
  engines: Engine[];
  /** Engines whose run finished with warnings: marked, and explained on hover. */
  incomplete?: Engine[];
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {engines.map((engine) =>
        incomplete.includes(engine) ? (
          <Tooltip key={engine}>
            <TooltipTrigger asChild>
              <Badge
                variant="outline"
                tabIndex={0}
                className="border-sev-medium/50 font-mono text-[0.7rem] tracking-wide text-sev-medium"
              >
                {engine}
                <TriangleAlertIcon aria-label="incomplete" />
              </Badge>
            </TooltipTrigger>
            <TooltipContent className="max-w-64">
              This {engine} run finished with warnings (for example a file it
              could not parse), so findings it did not report were not marked
              fixed.
            </TooltipContent>
          </Tooltip>
        ) : (
          <Badge
            key={engine}
            variant="outline"
            className="font-mono text-[0.6875rem] tracking-wide text-muted-foreground"
          >
            {engine}
          </Badge>
        ),
      )}
    </div>
  );
}

const ACRONYMS: Record<string, string> = {
  sql: "SQL",
  nosql: "NoSQL",
  xss: "XSS",
  ssrf: "SSRF",
  csrf: "CSRF",
  xxe: "XXE",
  dos: "DoS",
  // Words in DAST (ZAP) alert names, e.g. "x-content-type-options-header-missing".
  x: "X",
  csp: "CSP",
  http: "HTTP",
  https: "HTTPS",
  cors: "CORS",
  hsts: "HSTS",
  coep: "COEP",
  coop: "COOP",
  corp: "CORP",
  url: "URL",
  api: "API",
  jwt: "JWT",
  tls: "TLS",
  ssl: "SSL",
};

/** "sql-injection" -> "SQL injection", "hardcoded-secret" -> "Hardcoded secret". */
export function formatVulnerabilityType(value: string): string {
  return value
    .split("-")
    .map((word, index) => {
      const acronym = ACRONYMS[word];
      if (acronym) return acronym;
      return index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word;
    })
    .join(" ");
}
