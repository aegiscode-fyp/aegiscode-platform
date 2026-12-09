"use client";

import { BugIcon, KeyRoundIcon, RadarIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { RadarIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EngineBadges, formatVulnerabilityType } from "@/features/findings/components/badges";
import { useProject } from "@/features/projects/api";
import { Metric, MetricGroup, SeverityBar } from "@/features/projects/components/kpi-card";
import { type ReportSummary, type TrendRange, useReportSummary, useTrends } from "@/features/reports/api";
import { TrendChart } from "@/features/reports/components/trend-chart";
import { ExportMenu } from "@/features/reports/components/export-menu";
import { errorMessage } from "@/lib/api/errors";
import { ENGINES, SEVERITIES, type Engine } from "@/lib/api/types";
import { formatDateTime, plural, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

const SOURCE_LABEL: Record<string, string> = { ci: "CI", cli: "CLI", vscode: "VS Code", mcp: "MCP" };
const RANGES: { value: TrendRange; label: string }[] = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "all", label: "All" },
];

export function OverviewView({ orgId, projectId }: { orgId: string; projectId: string }) {
  const project = useProject(projectId);
  const summary = useReportSummary(projectId);
  const base = `/orgs/${orgId}/projects/${projectId}`;
  const data = summary.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={project.data?.name ?? "Overview"}
        description={
          data?.lastScan
            ? `Last scan ${timeAgo(data.lastScan.receivedAt)} via ${SOURCE_LABEL[data.lastScan.source] ?? data.lastScan.source} · ${plural(data.totalScans, "scan")} in total`
            : "Security posture of this project."
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={`${base}/findings`}>
                <BugIcon /> View findings
              </Link>
            </Button>
            {data?.hasData ? <ExportMenu projectId={projectId} /> : null}
          </>
        }
      />

      {summary.isError ? (
        // UC-07 E4: the backend is unreachable or failed; never show stale or empty numbers.
        <ErrorState message={errorMessage(summary.error)} onRetry={() => void summary.refetch()} />
      ) : summary.isPending ? (
        <OverviewSkeleton />
      ) : data && !data.hasData ? (
        <EmptyState
          icon={RadarIcon}
          illustration={<RadarIllustration />}
          title="No findings received yet"
          description={
            project.data?.hasApiKey
              ? "Your API key is ready. Run the AegisCode scanner in your project and results will appear here."
              : "Generate an API key in project settings, then run the AegisCode scanner with it. Your code stays on your machine."
          }
          action={
            <Button asChild>
              <Link href={`${base}/settings`}>
                <KeyRoundIcon /> {project.data?.hasApiKey ? "Set up a scanner" : "Generate API key"}
              </Link>
            </Button>
          }
        />
      ) : data ? (
        <Dashboard data={data} base={base} projectId={projectId} />
      ) : null}
    </div>
  );
}

function Dashboard({ data, base, projectId }: { data: ReportSummary; base: string; projectId: string }) {
  const [range, setRange] = useState<TrendRange>("30d");
  const trends = useTrends(projectId, range);
  const open = SEVERITIES.reduce((sum, s) => sum + (data.severity[s] ?? 0), 0);
  const criticalHigh = (data.severity.critical ?? 0) + (data.severity.high ?? 0);
  const topMax = Math.max(1, ...data.topTypes.map((t) => t.count));
  const findings = `${base}/findings`;

  return (
    <>
      <MetricGroup>
        <Metric
          label="Open findings"
          value={open}
          href={findings}
          hint={`${data.status.confirmed ?? 0} confirmed, ${data.status.open ?? 0} awaiting triage`}
        />
        <Metric
          label="Critical and high"
          value={criticalHigh}
          tone="critical"
          href={`${findings}?severity=critical&severity=high`}
          hint={criticalHigh ? "Fix these first" : "Nothing urgent open"}
        />
        <Metric
          label="Fixed in 30 days"
          value={data.fixedLast30Days}
          tone="success"
          href={`${findings}?status=fixed`}
          hint={`${data.status.fixed ?? 0} fixed since the first scan`}
        />
        <Metric
          label="Scans"
          value={data.totalScans}
          href={`${base}/scans`}
          hint={
            data.lastScan
              ? `Latest ${timeAgo(data.lastScan.receivedAt)} via ${SOURCE_LABEL[data.lastScan.source] ?? data.lastScan.source}`
              : undefined
          }
        />
      </MetricGroup>

      <Card size="sm" className="gap-3 px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">Open findings by severity</h2>
          <span className="text-xs text-muted-foreground">Open and confirmed. Select a severity to see them.</span>
        </div>
        <SeverityBar counts={data.severity} findingsHref={findings} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Trend</CardTitle>
            <CardDescription>Open findings over time, by severity.</CardDescription>
            <CardAction>
              <Tabs value={range} onValueChange={(v) => setRange(v as TrendRange)}>
                <TabsList aria-label="Trend range" className="h-8">
                  {RANGES.map((r) => (
                    <TabsTrigger key={r.value} value={r.value} className="px-2.5 text-xs">
                      {r.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </CardAction>
          </CardHeader>
          <CardContent>
            {trends.isError ? (
              <ErrorState message={errorMessage(trends.error)} onRetry={() => void trends.refetch()} />
            ) : trends.data ? (
              <div className={cn("transition-opacity", trends.isPlaceholderData && "opacity-60")}>
                <TrendChart points={trends.data.points} />
              </div>
            ) : (
              <Skeleton className="h-56 w-full rounded-md" />
            )}
          </CardContent>
        </Card>

        <LatestScanCard scan={data.lastScan} scansHref={`${base}/scans`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Most frequent vulnerability types</CardTitle>
          <CardDescription>Open findings. Select a type to see its findings.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.topTypes.length ? (
            <ol className="divide-y">
              {data.topTypes.map((t) => (
                <li key={t.vulnerabilityType}>
                  <Link
                    href={`${findings}?type=${encodeURIComponent(t.vulnerabilityType)}`}
                    className="group flex items-center gap-4 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className="w-56 truncate group-hover:underline group-hover:underline-offset-4"
                      title={formatVulnerabilityType(t.vulnerabilityType)}
                    >
                      {formatVulnerabilityType(t.vulnerabilityType)}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div
                        className="h-full rounded-full bg-foreground/35"
                        style={{ width: `${(t.count / topMax) * 100}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-medium tabular-nums">{t.count}</span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">No open findings.</p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-4 text-sm">
            <span className="text-muted-foreground">Reported by engine</span>
            {ENGINES.map((engine) => (
              <span key={engine} className="flex items-center gap-2">
                <EngineBadges engines={[engine as Engine]} />
                <span className="tabular-nums">{data.engines[engine] ?? 0}</span>
              </span>
            ))}
          </div>
        </CardContent>
      </Card>
    </>
  );
}

function seconds(ms: number): string {
  return ms >= 60_000 ? `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s` : `${(ms / 1000).toFixed(1)}s`;
}

function LatestScanCard({ scan, scansHref }: { scan: ReportSummary["lastScan"]; scansHref: string }) {
  const durations = Object.entries(scan?.durationsMs ?? {});
  return (
    <Card>
      <CardHeader>
        <CardTitle>Latest scan</CardTitle>
        <CardDescription>{scan ? formatDateTime(scan.receivedAt) : "No scans yet"}</CardDescription>
        <CardAction>
          <Button asChild variant="ghost" size="sm">
            <Link href={scansHref}>History</Link>
          </Button>
        </CardAction>
      </CardHeader>
      {scan ? (
        <CardContent className="space-y-4 text-sm">
          <div className="grid grid-cols-3 divide-x rounded-md border">
            <Stat label="New" value={scan.newFindings} className={scan.newFindings ? "text-sev-high" : undefined} />
            <Stat label="Fixed" value={scan.fixedFindings} className={scan.fixedFindings ? "text-success" : undefined} />
            <Stat label="Reopened" value={scan.reopenedFindings} />
          </div>
          <dl className="space-y-2.5">
            <Row label="Engines">
              <EngineBadges engines={scan.engines as Engine[]} incomplete={scan.incompleteEngines as Engine[]} />
            </Row>
            <Row label="Scope">{scan.scope === "partial" ? "Partial" : "Full"}</Row>
            {scan.commit ? (
              <Row label="Commit">
                <span className="font-mono text-xs">{scan.commit.slice(0, 7)}</span>
              </Row>
            ) : null}
            {durations.length ? (
              <Row label="Duration">
                <span className="font-mono text-xs">
                  {durations.map(([engine, ms]) => `${engine} ${seconds(ms)}`).join(" · ")}
                </span>
              </Row>
            ) : null}
            <Row label="Source">
              {SOURCE_LABEL[scan.source] ?? scan.source}
              <span className="ml-1.5 font-mono text-xs text-muted-foreground">v{scan.scannerVersion}</span>
            </Row>
            <Row label="Findings reported">{scan.totalFindings}</Row>
          </dl>
        </CardContent>
      ) : null}
    </Card>
  );
}

function OverviewSkeleton() {
  // Same sizes as the real cards, so the layout does not jump when data arrives.
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading overview">
      <Skeleton className="h-28 rounded-lg" />
      <Skeleton className="h-20 rounded-lg" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-lg lg:col-span-2" />
        <Skeleton className="h-80 rounded-lg" />
      </div>
    </div>
  );
}

function Stat({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="px-3 py-2.5 text-center">
      <p className={cn("text-lg font-semibold tabular-nums", className)}>{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right">{children}</dd>
    </div>
  );
}
