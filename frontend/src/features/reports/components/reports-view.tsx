"use client";

import { BracesIcon, FileTextIcon, HistoryIcon } from "lucide-react";
import { useState } from "react";

import { ReportIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage } from "@/lib/api/errors";
import { formatDateTime, plural, timeAgo } from "@/lib/format";

import { type ComplianceStandard, useRecentExports } from "../api";
import { ExportMenu } from "./export-menu";

const FORMATS = [
  {
    icon: FileTextIcon,
    title: "PDF report",
    text: "Cover, summary, severity chart, OWASP Top 10 table with the CWE breakdown, and the open findings grouped by severity (up to 500 rows). For reviews, audits and printing.",
  },
  {
    icon: BracesIcon,
    title: "JSON data",
    text: "The same summary and both OWASP editions, plus every open finding with the same field names as the API. Its JSON Schema is in docs/report-export.schema.json.",
  },
];

/** UC-07 "View and Manage Security Reports": export (FR-27) and the record of past exports. */
export function ReportsView({ projectId }: { projectId: string }) {
  const [standard, setStandard] = useState<ComplianceStandard>("owasp2025");
  const exports = useRecentExports(projectId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Download this project's security report. Only anonymized findings are included, never source code."
        actions={
          <>
            <Tabs value={standard} onValueChange={(v) => setStandard(v as ComplianceStandard)}>
              <TabsList aria-label="OWASP edition in the report">
                <TabsTrigger value="owasp2025">OWASP 2025</TabsTrigger>
                <TabsTrigger value="owasp2021">OWASP 2021</TabsTrigger>
              </TabsList>
            </Tabs>
            <ExportMenu projectId={projectId} options={{ standard }} />
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        {FORMATS.map(({ icon: Icon, title, text }) => (
          <Card key={title}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" /> {title}
              </CardTitle>
              <CardDescription>{text}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent exports</CardTitle>
          <CardDescription>Who downloaded a report and when. The files themselves are not stored.</CardDescription>
        </CardHeader>
        <CardContent>
          {exports.isError ? (
            <ErrorState message={errorMessage(exports.error)} onRetry={() => void exports.refetch()} />
          ) : exports.isPending ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : exports.data.length === 0 ? (
            <EmptyState
              icon={HistoryIcon}
              illustration={<ReportIllustration />}
              title="No exports yet"
              description="Use Export to download the first PDF or JSON report."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Format</TableHead>
                  <TableHead>Exported by</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead className="text-right">Findings</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exports.data.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Badge variant="outline" className="font-mono uppercase">
                        {r.format}
                      </Badge>
                    </TableCell>
                    <TableCell>{r.generatedBy?.name ?? "Deleted account"}</TableCell>
                    <TableCell title={formatDateTime(r.generatedAt)}>{timeAgo(r.generatedAt)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {plural(r.findingCount, "finding")}
                      {r.truncated ? <span className="text-muted-foreground"> (first part)</span> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
