"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import type { Trends } from "@/features/reports/api";
import { SEVERITY_CHART_CONFIG } from "@/features/reports/components/severity-chart";
import { SEVERITIES } from "@/lib/api/types";

type Point = Trends["points"][number];
type Row = { date: string; new: number; fixed: number } & Record<(typeof SEVERITIES)[number], number>;

const STACK_ORDER = ["info", "low", "medium", "high", "critical"] as const; // critical on top

function dayLabel(iso: string, withYear = false): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC", // the API buckets by UTC day
  });
}

function toRows(points: Point[]): Row[] {
  return points.map((p) => ({
    date: p.date,
    new: p.new,
    fixed: p.fixed,
    critical: p.open.critical ?? 0,
    high: p.open.high ?? 0,
    medium: p.open.medium ?? 0,
    low: p.open.low ?? 0,
    info: p.open.info ?? 0,
  }));
}

function TrendTooltip({ active, payload }: { active?: boolean; payload?: { payload?: Row }[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const total = SEVERITIES.reduce((sum, s) => sum + row[s], 0);
  return (
    <div className="grid min-w-40 gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">{dayLabel(row.date, true)}</p>
      {SEVERITIES.filter((s) => row[s] > 0).map((s) => (
        <div key={s} className="flex items-center gap-2">
          <span className="size-2 rounded-[2px]" style={{ background: `var(--color-${s})` }} />
          <span className="text-muted-foreground">{SEVERITY_CHART_CONFIG[s].label}</span>
          <span className="ml-auto font-mono tabular-nums">{row[s]}</span>
        </div>
      ))}
      <div className="flex justify-between border-t pt-1">
        <span className="text-muted-foreground">Open</span>
        <span className="font-mono tabular-nums">{total}</span>
      </div>
      <div className="flex justify-between text-muted-foreground">
        <span>New · fixed that day</span>
        <span className="font-mono tabular-nums">
          +{row.new} · −{row.fixed}
        </span>
      </div>
    </div>
  );
}

/** Open findings per severity over time, stacked (plan F4), with a hidden data table. */
export function TrendChart({ points }: { points: Point[] }) {
  const rows = toRows(points);
  return (
    <>
      <ChartContainer config={SEVERITY_CHART_CONFIG} className="aspect-auto h-56 w-full" aria-hidden="true">
        <AreaChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            minTickGap={28}
            tickFormatter={(value: string) => dayLabel(value)}
          />
          <YAxis allowDecimals={false} width={32} tickLine={false} axisLine={false} />
          <ChartTooltip cursor content={<TrendTooltip />} />
          {STACK_ORDER.map((key) => (
            <Area
              key={key}
              dataKey={key}
              type="monotone"
              stackId="open"
              stroke={`var(--color-${key})`}
              fill={`var(--color-${key})`}
              fillOpacity={0.25}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ChartContainer>
      <table className="sr-only">
        <caption>Open findings per day by severity, with new and fixed counts</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {SEVERITIES.map((s) => (
              <th key={s} scope="col">
                {SEVERITY_CHART_CONFIG[s].label}
              </th>
            ))}
            <th scope="col">New</th>
            <th scope="col">Fixed</th>
          </tr>
        </thead>
        <tbody>
          {rows
            .filter((r, i) => i === rows.length - 1 || r.new || r.fixed)
            .map((r) => (
              <tr key={r.date}>
                <th scope="row">{dayLabel(r.date, true)}</th>
                {SEVERITIES.map((s) => (
                  <td key={s}>{r[s]}</td>
                ))}
                <td>{r.new}</td>
                <td>{r.fixed}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </>
  );
}
