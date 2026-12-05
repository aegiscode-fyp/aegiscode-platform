"use client";

import { useRouter } from "next/navigation";
import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from "recharts";

import { type ChartConfig, ChartContainer } from "@/components/ui/chart";
import { SEVERITIES, type Severity } from "@/lib/api/types";

export const SEVERITY_CHART_CONFIG = {
  critical: { label: "Critical", color: "var(--sev-critical)" },
  high: { label: "High", color: "var(--sev-high)" },
  medium: { label: "Medium", color: "var(--sev-medium)" },
  low: { label: "Low", color: "var(--sev-low)" },
  info: { label: "Info", color: "var(--sev-info)" },
} satisfies ChartConfig;

/**
 * Open findings per severity as horizontal bars, fixed severity colours, the number at the end
 * of each bar (plan F4). A bar opens the Findings screen filtered by that severity. The label
 * is always shown next to the colour, and a hidden table carries the same numbers.
 */
export function SeverityChart({ counts, findingsHref }: { counts: Record<string, number>; findingsHref: string }) {
  const router = useRouter();
  const data = SEVERITIES.map((severity) => ({
    severity,
    label: SEVERITY_CHART_CONFIG[severity].label,
    count: counts[severity] ?? 0,
  }));
  const open = (severity: Severity) => router.push(`${findingsHref}?severity=${severity}`);

  return (
    <>
      <ChartContainer config={SEVERITY_CHART_CONFIG} className="aspect-auto h-52 w-full" aria-hidden="true">
        <BarChart data={data} layout="vertical" margin={{ left: 4, right: 36, top: 4, bottom: 4 }} barCategoryGap={8}>
          <YAxis dataKey="label" type="category" tickLine={false} axisLine={false} width={64} />
          <XAxis type="number" hide allowDecimals={false} />
          <Bar
            dataKey="count"
            radius={4}
            minPointSize={2}
            className="cursor-pointer"
            onClick={(entry: { payload?: { severity?: Severity } }) => {
              if (entry.payload?.severity) open(entry.payload.severity);
            }}
          >
            {data.map((row) => (
              <Cell key={row.severity} fill={`var(--color-${row.severity})`} />
            ))}
            <LabelList dataKey="count" position="right" className="fill-foreground tabular-nums" fontSize={12} />
          </Bar>
        </BarChart>
      </ChartContainer>
      <table className="sr-only">
        <caption>Open findings by severity</caption>
        <tbody>
          {data.map((row) => (
            <tr key={row.severity}>
              <th scope="row">{row.label}</th>
              <td>
                <a href={`${findingsHref}?severity=${row.severity}`}>{row.count}</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
