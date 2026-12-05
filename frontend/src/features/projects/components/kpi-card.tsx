import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { cn } from "@/lib/utils";

/** KPI tile in the Tremor style: label, big number, small context line, coloured accent. */
export function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  accentClassName = "bg-primary",
}: {
  label: string;
  value: number;
  hint?: ReactNode;
  icon: LucideIcon;
  accentClassName?: string;
}) {
  return (
    <Card className="relative gap-3 overflow-hidden p-5">
      <div className={cn("absolute inset-y-0 left-0 w-1", accentClassName)} aria-hidden="true" />
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{label}</span>
        <Icon className="size-4" aria-hidden="true" />
      </div>
      <p className="text-3xl font-semibold tabular-nums tracking-tight">
        {value === 0 ? "0" : <NumberTicker value={value} />}
      </p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  );
}
