"use client";

import {
  ActivityIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GitCompareArrowsIcon,
  ListIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { RadarIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useScans } from "@/features/findings/api";
import {
  EngineBadges,
  SEVERITY_DOT,
} from "@/features/findings/components/badges";
import { errorMessage } from "@/lib/api/errors";
import { SEVERITIES } from "@/lib/api/types";
import { formatDateTime, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

function durationLabel(start: string, end: string): string {
  const seconds = Math.max(
    0,
    Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000),
  );
  return seconds < 60
    ? `${seconds}s`
    : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function ScansView({
  orgId,
  projectId,
}: {
  orgId: string;
  projectId: string;
}) {
  const base = `/orgs/${orgId}/projects/${projectId}`;
  const [page, setPage] = useState(1);
  const scans = useScans(projectId, page);
  const total = scans.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scans"
        description="Every result submitted by the scanner, newest first."
        actions={
          total >= 2 ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={`${base}/scans/compare`}>
                <GitCompareArrowsIcon /> Compare scans
              </Link>
            </Button>
          ) : null
        }
      />

      {scans.isError ? (
        <ErrorState
          message={errorMessage(scans.error)}
          onRetry={() => void scans.refetch()}
        />
      ) : scans.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : scans.data.items.length === 0 ? (
        <EmptyState
          icon={ActivityIcon}
          illustration={<RadarIllustration />}
          title="No scans yet"
          description="Results appear here when the scanner submits them with this project's API key."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>Received</TableHead>
                <TableHead className="hidden md:table-cell">Engines</TableHead>
                <TableHead>Findings</TableHead>
                <TableHead className="hidden sm:table-cell">Changes</TableHead>
                <TableHead className="hidden lg:table-cell">Source</TableHead>
                <TableHead className="hidden text-right lg:table-cell">
                  Duration
                </TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody
              className={scans.isPlaceholderData ? "opacity-60" : undefined}
            >
              {scans.data.items.map((scan, index) => {
                // The scan just before this one: next in this page, or the first of the next page.
                const previous = scans.data.items[index + 1];
                return (
                  <TableRow key={scan.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Tooltip>
                          <TooltipTrigger className="text-left">
                            <span className="font-medium">
                              {timeAgo(scan.receivedAt)}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {formatDateTime(scan.receivedAt)}
                          </TooltipContent>
                        </Tooltip>
                        {scan.scope === "partial" ? (
                          <Tooltip>
                            <TooltipTrigger className="rounded-md border px-1.5 py-px text-[0.7rem] text-muted-foreground">
                              partial
                            </TooltipTrigger>
                            <TooltipContent>
                              Only part of the project was scanned, so no
                              finding was marked fixed.
                            </TooltipContent>
                          </Tooltip>
                        ) : null}
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">
                        v{scan.scannerVersion}
                        {scan.commit ? (
                          <span title={scan.commit}>
                            {" "}
                            · {scan.commit.slice(0, 7)}
                          </span>
                        ) : null}
                      </p>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <EngineBadges
                        engines={scan.engines}
                        incomplete={scan.incompleteEngines}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <span className="w-8 tabular-nums font-medium">
                          {scan.totalFindings}
                        </span>
                        <div className="hidden gap-1.5 text-xs text-muted-foreground xl:flex">
                          {SEVERITIES.filter(
                            (s) => (scan.severityCounts[s] ?? 0) > 0,
                          ).map((s) => (
                            <span
                              key={s}
                              className="inline-flex items-center gap-1"
                            >
                              <span
                                className={cn(
                                  "size-2 rounded-sm",
                                  SEVERITY_DOT[s],
                                )}
                                aria-hidden="true"
                              />
                              {scan.severityCounts[s]}{" "}
                              <span className="sr-only">{s}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-xs sm:table-cell">
                      <span className={scan.newFindings ? "text-sev-high" : "text-muted-foreground"}>
                        +{scan.newFindings} new
                      </span>
                      <span className="mx-1.5 text-muted-foreground">·</span>
                      <span className={scan.fixedFindings ? "text-success" : "text-muted-foreground"}>
                        {scan.fixedFindings} fixed
                      </span>
                      {scan.reopenedFindings ? (
                        <>
                          <span className="mx-1.5 text-muted-foreground">
                            ·
                          </span>
                          <span className="text-sev-medium">
                            {scan.reopenedFindings} reopened
                          </span>
                        </>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs uppercase lg:table-cell">
                      {scan.source}
                    </TableCell>
                    <TableCell className="hidden text-right text-sm text-muted-foreground lg:table-cell">
                      {durationLabel(scan.scanStartedAt, scan.scanFinishedAt)}
                      {Object.keys(scan.durationsMs).length ? (
                        <p className="font-mono text-xs">
                          {Object.entries(scan.durationsMs)
                            .map(([engine, ms]) => `${engine} ${formatMs(ms)}`)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" asChild>
                          <Link
                            href={`${base}/findings?scan=${scan.id}&status=all`}
                            aria-label={`Findings reported by the scan of ${formatDateTime(scan.receivedAt)}`}
                          >
                            <ListIcon />{" "}
                            <span className="hidden xl:inline">Findings</span>
                          </Link>
                        </Button>
                        {previous ? (
                          <Button variant="ghost" size="sm" asChild>
                            <Link
                              href={`${base}/scans/compare?from=${previous.id}&to=${scan.id}`}
                              aria-label={`Compare the scan of ${formatDateTime(scan.receivedAt)} with the one before`}
                            >
                              <GitCompareArrowsIcon />{" "}
                              <span className="hidden xl:inline">Compare</span>
                            </Link>
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {total > 20 ? (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {page} of {pages}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeftIcon /> Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ChevronRightIcon />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 2710 -> "2.7 s", 284000 -> "4 min 44 s" (per-engine durations, NFR-13). */
function formatMs(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`;
}
