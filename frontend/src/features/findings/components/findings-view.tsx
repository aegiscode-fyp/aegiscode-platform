"use client";

import {
  BugIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HistoryIcon,
  ListFilterIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AllClearIllustration, SearchIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { useHydrated } from "@/hooks/use-hydrated";
import { ExportMenu } from "@/features/reports/components/export-menu";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useFindingFacets,
  useFindings,
  type FindingFilters,
} from "@/features/findings/api";
import {
  formatVulnerabilityType,
  statusLabel,
} from "@/features/findings/components/badges";
import { BulkStatusBar } from "@/features/findings/components/bulk-status-bar";
import { FilterMenu } from "@/features/findings/components/filter-menu";
import { FindingSheet } from "@/features/findings/components/finding-sheet";
import { FindingsTable } from "@/features/findings/components/findings-table";
import { SearchBox } from "@/features/findings/components/search-box";
import {
  OWASP_CODES,
  useFindingFilters,
} from "@/features/findings/hooks/use-finding-filters";
import type { OwaspEdition } from "@/features/findings/owasp";
import { useProject } from "@/features/projects/api";
import { errorMessage } from "@/lib/api/errors";
import {
  ENGINES,
  FINDING_STATUSES,
  SEVERITIES,
  type FindingStatus,
} from "@/lib/api/types";
import { useReportSummary } from "@/features/reports/api";
import { plural } from "@/lib/format";

type StatusTab =
  "active" | "open" | "confirmed" | "fixed" | "dismissed" | "all";
const STATUS_TABS: Record<
  StatusTab,
  { label: string; statuses: readonly FindingStatus[] }
> = {
  active: { label: "Active", statuses: ["open", "confirmed"] },
  open: { label: "Open", statuses: ["open"] },
  confirmed: { label: "Confirmed", statuses: ["confirmed"] },
  fixed: { label: "Fixed", statuses: ["fixed"] },
  dismissed: { label: "Dismissed", statuses: ["dismissed"] },
  all: { label: "All", statuses: FINDING_STATUSES },
};

const SORT_LABELS: Record<FindingFilters["sort"], string> = {
  severity: "Severity",
  lastSeen: "Last seen",
  firstSeen: "First seen",
};

export function FindingsView({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const { filters, setFilters, reset } = useFindingFilters();
  const findings = useFindings(projectId, filters);
  const facets = useFindingFacets(projectId);
  const typeCounts = new Map(
    (facets.data?.types ?? []).map((f) => [f.value ?? "", f.count]),
  );
  const cweCounts = new Map(
    (facets.data?.cwes ?? []).map((f) => [f.value ?? "none", f.count]),
  );
  // A value chosen in the URL stays selectable even if no finding has it any more.
  const typeOptions = [...new Set([...typeCounts.keys(), ...filters.type])];
  const cweOptions = [...new Set([...cweCounts.keys(), ...filters.cwe])];
  const [selected, setSelected] = useState<string | null>(null);
  // Inside <Suspense>, this view hydrates after the sidebar may already have loaded the project:
  // keep the server's (read-only) output until hydration is done to avoid a mismatch.
  const hydrated = useHydrated();
  const canEdit = hydrated && project.data?.myRole === "admin";
  // Ticked findings (admins only). Changing a filter or page starts a fresh selection.
  const filtersKey = JSON.stringify(filters);
  const [ticked, setTicked] = useState<{ key: string; ids: Set<string> }>({
    key: "",
    ids: new Set(),
  });
  const tickedIds = ticked.key === filtersKey ? ticked.ids : new Set<string>();
  const visibleTicked = (findings.data?.items ?? [])
    .map((f) => f.id)
    .filter((id) => tickedIds.has(id));
  const setTickedIds = (ids: Set<string>) => setTicked({ key: filtersKey, ids });

  const summary = useReportSummary(projectId);
  const statusCounts = summary.data?.status as
    Partial<Record<FindingStatus, number>> | undefined;
  const statusKey = [...filters.status].sort().join();
  const statusTab = (Object.keys(STATUS_TABS) as StatusTab[]).find(
    (tab) => [...STATUS_TABS[tab].statuses].sort().join() === statusKey,
  );

  const without = <T,>(list: T[], value: T) => list.filter((v) => v !== value);
  const chips: {
    key: string;
    label: string;
    value: string;
    clear: () => void;
  }[] = [
    ...filters.severity.map((v) => ({
      key: `s-${v}`,
      label: "Severity",
      value: v,
      clear: () => setFilters({ severity: without(filters.severity, v) }),
    })),
    ...filters.engine.map((v) => ({
      key: `e-${v}`,
      label: "Engine",
      value: v,
      clear: () => setFilters({ engine: without(filters.engine, v) }),
    })),
    ...filters.owasp.map((v) => ({
      key: `o-${v}`,
      label: "OWASP",
      value: v === "unmapped" ? "Not mapped" : `${v}:${filters.owaspEdition}`,
      clear: () => setFilters({ owasp: without(filters.owasp, v) }),
    })),
    ...filters.type.map((v) => ({
      key: `t-${v}`,
      label: "Type",
      value: formatVulnerabilityType(v),
      clear: () => setFilters({ type: without(filters.type, v) }),
    })),
    ...filters.cwe.map((v) => ({
      key: `c-${v}`,
      label: "CWE",
      value: v === "none" ? "No CWE" : v,
      clear: () => setFilters({ cwe: without(filters.cwe, v) }),
    })),
    ...(statusTab
      ? []
      : filters.status.map((v) => ({
          key: `st-${v}`,
          label: "Status",
          value: statusLabel(v),
          clear: () => setFilters({ status: without(filters.status, v) }),
        }))),
  ];

  const total = findings.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / filters.pageSize));
  const filtered =
    filters.severity.length +
      filters.engine.length +
      filters.owasp.length +
      filters.type.length +
      filters.cwe.length >
      0 ||
    filters.q.trim() !== "" ||
    filters.scan !== null ||
    [...filters.status].sort().join() !== "confirmed,open";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Findings"
        description={
          canEdit
            ? "Triage findings: confirm real issues, dismiss false positives. Fixed is set by the scanner."
            : "Findings reported by the scanner for this project (read-only)."
        }
        actions={
          <ExportMenu
            projectId={projectId}
            options={{
              filters,
              standard:
                filters.owaspEdition === "2021" ? "owasp2021" : "owasp2025",
            }}
            hint={
              filtered
                ? "Lists the findings that match these filters"
                : undefined
            }
          />
        }
      />

      {filters.scan ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <HistoryIcon
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <span>Showing the findings reported by one scan.</span>
          <Button variant="link" size="sm" className="h-auto p-0" asChild>
            <Link href="scans">Scan history</Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => setFilters({ scan: null })}
          >
            Show all findings <XIcon />
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={statusTab ?? ""}
          onValueChange={(value) =>
            setFilters({
              status: [...STATUS_TABS[value as StatusTab].statuses],
            })
          }
        >
          <TabsList aria-label="Finding status" className="h-8 max-w-full justify-start overflow-x-auto">
            {(Object.keys(STATUS_TABS) as StatusTab[]).map((tab) => (
              <TabsTrigger
                key={tab}
                value={tab}
                className="gap-1.5 px-2.5 text-xs"
              >
                {STATUS_TABS[tab].label}
                {statusCounts ? (
                  <span className="tabular-nums text-muted-foreground">
                    {STATUS_TABS[tab].statuses.reduce(
                      (sum, st) => sum + (statusCounts[st] ?? 0),
                      0,
                    )}
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Sort by</span>
          <Select
            value={filters.sort}
            onValueChange={(sort) =>
              setFilters({ sort: sort as FindingFilters["sort"] })
            }
          >
            <SelectTrigger
              size="sm"
              className="w-32"
              aria-label="Sort findings"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {Object.entries(SORT_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchBox
          value={filters.q}
          onChange={(q) => setFilters({ q })}
          label="Search file path or endpoint"
          placeholder="Search path or endpoint…"
        />
        <ListFilterIcon
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
        <FilterMenu
          label="Severity"
          options={SEVERITIES}
          selected={filters.severity}
          onChange={(severity) => setFilters({ severity })}
          renderOption={(s) => <span className="capitalize">{s}</span>}
        />
        <FilterMenu
          label="Engine"
          options={ENGINES}
          selected={filters.engine}
          onChange={(engine) => setFilters({ engine })}
        />
        <FilterMenu
          label="OWASP"
          options={OWASP_CODES}
          selected={filters.owasp}
          onChange={(owasp) => setFilters({ owasp })}
          renderOption={(code) =>
            code === "unmapped"
              ? "Not mapped"
              : `${code}:${filters.owaspEdition}`
          }
        />
        <FilterMenu
          label="Type"
          options={typeOptions}
          selected={filters.type}
          onChange={(type) => setFilters({ type })}
          renderOption={(value) => (
            <span className="flex w-full justify-between gap-3">
              {formatVulnerabilityType(value)}
              <span className="tabular-nums text-muted-foreground">
                {typeCounts.get(value) ?? 0}
              </span>
            </span>
          )}
        />
        <FilterMenu
          label="CWE"
          options={cweOptions}
          selected={filters.cwe}
          onChange={(cwe) => setFilters({ cwe })}
          renderOption={(value) => (
            <span className="flex w-full justify-between gap-3">
              {value === "none" ? "No CWE" : value}
              <span className="tabular-nums text-muted-foreground">
                {cweCounts.get(value) ?? 0}
              </span>
            </span>
          )}
        />
        <Tabs
          value={filters.owaspEdition}
          // Categories differ between editions, so a category filter does not carry over.
          onValueChange={(edition) =>
            setFilters({ owaspEdition: edition as OwaspEdition, owasp: [] })
          }
        >
          <TabsList aria-label="OWASP Top 10 edition" className="h-8">
            <TabsTrigger value="2025" className="px-2.5 text-xs">
              OWASP 2025
            </TabsTrigger>
            <TabsTrigger value="2021" className="px-2.5 text-xs">
              2021
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {filtered ? (
          <Button variant="ghost" size="sm" onClick={reset}>
            Reset <XIcon />
          </Button>
        ) : null}
      </div>

      {chips.length ? (
        <ul
          className="-mt-2 flex flex-wrap items-center gap-1.5"
          aria-label="Active filters"
        >
          {chips.map((chip) => (
            <li key={chip.key}>
              <span className="inline-flex h-6 items-center gap-1 rounded-md border bg-card pr-0.5 pl-2 text-xs shadow-xs dark:shadow-none">
                <span className="text-muted-foreground">{chip.label}:</span>
                <span className="font-medium">{chip.value}</span>
                <button
                  type="button"
                  onClick={chip.clear}
                  aria-label={`Remove filter ${chip.label} ${chip.value}`}
                  className="ml-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <XIcon className="size-3" aria-hidden="true" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {findings.isError ? (
        <ErrorState
          message={errorMessage(findings.error)}
          onRetry={() => void findings.refetch()}
        />
      ) : findings.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : findings.data.items.length === 0 ? (
        <EmptyState
          icon={BugIcon}
          illustration={filtered ? <SearchIllustration /> : <AllClearIllustration />}
          title={
            filtered ? "No findings match these filters" : "No open findings"
          }
          description={
            filtered
              ? "Try removing a filter."
              : "Nothing open right now. New scan results will show up here automatically."
          }
          action={
            filtered ? (
              <Button variant="outline" onClick={reset}>
                Reset filters
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="space-y-2">
          {canEdit && visibleTicked.length > 0 ? (
            <BulkStatusBar
              projectId={projectId}
              ids={visibleTicked}
              onDone={() => setTickedIds(new Set())}
            />
          ) : null}
          <FindingsTable
            items={findings.data.items}
            owaspEdition={filters.owaspEdition}
            onSelect={setSelected}
            selectedId={selected}
            dimmed={findings.isPlaceholderData}
            checked={canEdit ? new Set(visibleTicked) : undefined}
            onCheckedChange={canEdit ? setTickedIds : undefined}
          />
        </div>
      )}

      {findings.data && total > 0 ? (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {plural(total, "finding")} · page {filters.page} of {pages}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page <= 1}
              onClick={() => setFilters({ page: filters.page - 1 })}
            >
              <ChevronLeftIcon /> Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page >= pages}
              onClick={() => setFilters({ page: filters.page + 1 })}
            >
              Next <ChevronRightIcon />
            </Button>
          </div>
        </div>
      ) : null}

      <FindingSheet
        projectId={projectId}
        findingId={selected}
        canEdit={canEdit}
        onClose={() => setSelected(null)}
        siblings={findings.data?.items.map((f) => f.id) ?? []}
        onNavigate={setSelected}
      />
    </div>
  );
}
