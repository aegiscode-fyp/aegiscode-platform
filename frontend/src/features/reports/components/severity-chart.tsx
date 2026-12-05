import type { ChartConfig } from "@/components/ui/chart";

/** Severity colours and labels shared by the charts (the overview uses a stacked bar instead). */
export const SEVERITY_CHART_CONFIG = {
  critical: { label: "Critical", color: "var(--sev-critical)" },
  high: { label: "High", color: "var(--sev-high)" },
  medium: { label: "Medium", color: "var(--sev-medium)" },
  low: { label: "Low", color: "var(--sev-low)" },
  info: { label: "Info", color: "var(--sev-info)" },
} satisfies ChartConfig;
