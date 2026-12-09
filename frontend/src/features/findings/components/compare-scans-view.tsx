"use client";

import { ArrowRightIcon, GitCompareArrowsIcon, InfoIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { CompareIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useScanComparison, useScans } from "@/features/findings/api";
import { FindingSheet } from "@/features/findings/components/finding-sheet";
import { FindingsTable } from "@/features/findings/components/findings-table";
import { useProject } from "@/features/projects/api";
import { useHydrated } from "@/hooks/use-hydrated";
import { errorMessage } from "@/lib/api/errors";
import type { Finding, Scan } from "@/lib/api/types";
import { formatDateTime, isObjectId, plural } from "@/lib/format";

const SCAN_CHOICES = 100;

function scanLabel(scan: Scan): string {
  const commit = scan.commit ? ` · ${scan.commit.slice(0, 7)}` : "";
  const partial = scan.scope === "partial" ? " · partial" : "";
  return `${formatDateTime(scan.receivedAt)}${commit}${partial}`;
}

/** Two scans side by side: what is new, what went away and how much stayed (FR-22, UC-07 step 6). */
export function CompareScansView({
  orgId,
  projectId,
}: {
  orgId: string;
  projectId: string;
}) {
  const base = `/orgs/${orgId}/projects/${projectId}`;
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const project = useProject(projectId);
  const hydrated = useHydrated();
  const canEdit = hydrated && project.data?.myRole === "admin";
  const [selected, setSelected] = useState<string | null>(null);

  const scans = useScans(projectId, 1, SCAN_CHOICES);
  const items = scans.data?.items ?? [];
  const valid = (id: string | null) => (id && isObjectId(id) ? id : null);
  // Default: the latest scan against the one before it.
  const from = valid(params.get("from")) ?? items[1]?.id ?? null;
  const to = valid(params.get("to")) ?? items[0]?.id ?? null;
  const comparison = useScanComparison(projectId, from, to);

  const choose = (key: "from" | "to", id: string) => {
    const next = new URLSearchParams();
    next.set("from", key === "from" ? id : (from ?? ""));
    next.set("to", key === "to" ? id : (to ?? ""));
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  // A scan chosen by link may be older than the newest 100: keep it in the list.
  const options = (id: string | null) =>
    id && !items.some((s) => s.id === id) && comparison.data
      ? [comparison.data.older, comparison.data.newer]
          .filter((s) => s.id === id)
          .concat(items)
      : items;

  const picker = (key: "from" | "to", value: string | null, label: string) => (
    <div className="grid gap-1.5">
      <span
        className="text-xs font-medium text-muted-foreground"
        id={`compare-${key}`}
      >
        {label}
      </span>
      <Select
        value={value ?? undefined}
        onValueChange={(id) => choose(key, id)}
      >
        <SelectTrigger
          className="w-full sm:w-80"
          aria-labelledby={`compare-${key}`}
        >
          <SelectValue placeholder="Choose a scan" />
        </SelectTrigger>
        <SelectContent>
          {options(value).map((scan) => (
            <SelectItem key={scan.id} value={scan.id}>
              {scanLabel(scan)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compare scans"
        description="What is new, what went away and what stayed between two scans."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={`${base}/scans`}>Scan history</Link>
          </Button>
        }
      />

      {scans.isError ? (
        <ErrorState
          message={errorMessage(scans.error)}
          onRetry={() => void scans.refetch()}
        />
      ) : scans.isPending ? (
        <Skeleton className="h-16" />
      ) : items.length < 2 ? (
        <EmptyState
          icon={GitCompareArrowsIcon}
          illustration={<CompareIllustration />}
          title="Not enough scans yet"
          description="Comparing needs at least two scans of this project."
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            {picker("from", from, "Earlier scan")}
            <ArrowRightIcon
              className="hidden size-4 shrink-0 text-muted-foreground sm:mb-2.5 sm:block"
              aria-hidden="true"
            />
            {picker("to", to, "Later scan")}
          </div>

          {from !== null && from === to ? (
            <Alert>
              <InfoIcon />
              <AlertTitle>Pick two different scans</AlertTitle>
            </Alert>
          ) : comparison.isError ? (
            <ErrorState
              message={errorMessage(comparison.error)}
              onRetry={() => void comparison.refetch()}
            />
          ) : comparison.isPending ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : (
            <ComparisonResult
              base={base}
              data={comparison.data}
              dimmed={comparison.isPlaceholderData}
              onSelect={setSelected}
            />
          )}
        </>
      )}

      <FindingSheet
        projectId={projectId}
        findingId={selected}
        canEdit={canEdit}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

function ComparisonResult({
  base,
  data,
  dimmed,
  onSelect,
}: {
  base: string;
  data: NonNullable<ReturnType<typeof useScanComparison>["data"]>;
  dimmed: boolean;
  onSelect: (id: string) => void;
}) {
  const goneLabel = data.fixedIsCertain ? "Fixed" : "Not reported";
  const list = (items: Finding[], total: number, empty: string) =>
    total === 0 ? (
      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        {empty}
      </p>
    ) : (
      <div className="space-y-2">
        <FindingsTable
          items={items}
          owaspEdition="2025"
          onSelect={onSelect}
          dimmed={dimmed}
        />
        {total > items.length ? (
          <p className="text-xs text-muted-foreground">
            Showing the {items.length} most severe of {total}.
          </p>
        ) : null}
      </div>
    );

  return (
    <div className="space-y-4">
      {data.older.id !== data.newer.id && !data.fixedIsCertain ? (
        <Alert>
          <InfoIcon />
          <AlertTitle>
            &ldquo;Not reported&rdquo; does not mean fixed
          </AlertTitle>
          <AlertDescription>
            The later scan was partial, or did not run every engine of the
            earlier one without warnings, so some findings may simply not have
            been scanned.
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs defaultValue="new">
        <TabsList aria-label="Comparison results">
          <TabsTrigger value="new">New ({data.newTotal})</TabsTrigger>
          <TabsTrigger value="fixed">
            {goneLabel} ({data.fixedTotal})
          </TabsTrigger>
          <TabsTrigger value="unchanged">
            Unchanged ({data.unchangedTotal})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="new" className="mt-4">
          {list(data.new, data.newTotal, "No new findings in the later scan.")}
        </TabsContent>
        <TabsContent value="fixed" className="mt-4">
          {list(
            data.fixed,
            data.fixedTotal,
            "Every finding of the earlier scan is still reported.",
          )}
        </TabsContent>
        <TabsContent value="unchanged" className="mt-4">
          <p className="rounded-xl border p-6 text-sm">
            {plural(data.unchangedTotal, "finding")} reported by both scans.{" "}
            {data.unchangedTotal > 0 ? (
              <Link
                className="font-medium underline-offset-4 hover:underline"
                href={`${base}/findings?scan=${data.newer.id}&status=all`}
              >
                See all findings of the later scan
              </Link>
            ) : null}
          </p>
        </TabsContent>
      </Tabs>
    </div>
  );
}
