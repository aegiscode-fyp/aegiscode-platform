"use client";

import {
  ActivityIcon,
  AlertOctagonIcon,
  BugIcon,
  CheckCircle2Icon,
  KeyRoundIcon,
  RadarIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EngineBadges, formatVulnerabilityType } from "@/features/findings/components/badges";
import { useProject } from "@/features/projects/api";
import { KpiCard } from "@/features/projects/components/kpi-card";
import { type ReportSummary, type TrendRange, useReportSummary, useTrends } from "@/features/reports/api";
import { SeverityChart } from "@/features/reports/components/severity-chart";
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
  const topMax = Math.max(1, ...data.topTypes.map((t) => t.count));

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Open findings"
          value={open}
          icon={BugIcon}
          accentClassName="bg-sev-high"
          hint={`${data.status.confirmed ?? 0} confirmed by your team`}
        />
        <KpiCard
          label="Critical & high"
          value={(data.severity.critical ?? 0) + (data.severity.high ?? 0)}
          icon={AlertOctagonIcon}
          accentClassName="bg-sev-critical"
          hint="Open, fix these first"
        />
        <KpiCard
          label="Fixed in 30 days"
          value={data.fixedLast30Days}
          icon={CheckCircle2Icon}
          accentClassName="bg-primary"
          hint={`${data.status.fixed ?? 0} fixed in total`}
        />
        <KpiCard
          label="Scans"
          value={data.totalScans}
          icon={ActivityIcon}
          accentClassName="bg-chart-2"
          hint={
            data.lastScan
              ? `Latest ${timeAgo(data.lastScan.receivedAt)} via ${SOURCE_LABEL[data.lastScan.source] ?? data.lastScan.source}`
              : undefined
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Severity breakdown</CardTitle>
            <CardDescription>Open and confirmed findings. Select a bar to see them.</CardDescription>
          </CardHeader>
          <CardContent>
            <SeverityChart counts={data.severity} findingsHref={`${base}/findings`} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-base">Trend</CardTitle>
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
              <Skeleton className="h-56 w-full rounded-lg" />
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-base">Top vulnerability types</CardTitle>
            <CardDescription>Open findings, most frequent first.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.topTypes.length ? (
              <ol className="space-y-2.5">
                {data.topTypes.map((t) => (
                  <li key={t.vulnerabilityType} className="flex items-center gap-3 text-sm">
                    <span className="w-44 truncate" title={formatVulnerabilityType(t.vulnerabilityType)}>
                      {formatVulnerabilityType(t.vulnerabilityType)}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(t.count / topMax) * 100}%` }} />
                    </div>
                    <span className="w-8 text-right tabular-nums text-muted-foreground">{t.count}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">No open findings. Nice work.</p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-4 text-sm">
              <span className="text-muted-foreground">By engine</span>
              {ENGINES.map((engine) => (
                <span key={engine} className="flex items-center gap-2">
                  <EngineBadges engines={[engine as Engine]} />
                  <span className="tabular-nums">{data.engines[engine] ?? 0}</span>
                </span>
              ))}
            </div>
          </CardContent>
        </Card>

        <LatestScanCard scan={data.lastScan} />
      </div>
    </>
  );
}

function LatestScanCard({ scan }: { scan: ReportSummary["lastScan"] }) {
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle className="text-base">Latest scan</CardTitle>
        <CardDescription>{scan ? formatDateTime(scan.receivedAt) : "No scans yet"}</CardDescription>
      </CardHeader>
      {scan ? (
        <CardContent className="space-y-4 text-sm">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="New" value={scan.newFindings} className="text-sev-high" />
            <Stat label="Fixed" value={scan.fixedFindings} className="text-primary" />
            <Stat label="Reopened" value={scan.reopenedFindings} className="text-sev-medium" />
          </div>
          <dl className="space-y-2">
            <Row label="Engines">
              <EngineBadges engines={scan.engines as Engine[]} />
            </Row>
            <Row label="Scope">{scan.scope === "partial" ? "Partial (nothing marked fixed)" : "Full"}</Row>
            <Row label="Source">
              <span className="font-mono text-xs">{SOURCE_LABEL[scan.source] ?? scan.source}</span>
            </Row>
            <Row label="Scanner">
              <span className="font-mono text-xs">v{scan.scannerVersion}</span>
            </Row>
            <Row label="Findings">{scan.totalFindings}</Row>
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <Skeleton className="h-80 rounded-xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-xl lg:col-span-3" />
      </div>
    </div>
  );
}

function Stat({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="rounded-lg border bg-muted/30 py-2.5">
      <p className={cn("text-xl font-semibold tabular-nums", className)}>{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
