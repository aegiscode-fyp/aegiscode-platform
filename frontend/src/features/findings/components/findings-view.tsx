"use client";

import { BugIcon, ChevronLeftIcon, ChevronRightIcon, ListFilterIcon, XIcon } from "lucide-react";
import { useState } from "react";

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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useFindings, type FindingFilters } from "@/features/findings/api";
import {
  EngineBadges,
  SeverityBadge,
  StatusBadge,
  formatVulnerabilityType,
  statusLabel,
} from "@/features/findings/components/badges";
import { FilterMenu } from "@/features/findings/components/filter-menu";
import { FindingSheet } from "@/features/findings/components/finding-sheet";
import { OWASP_CODES, useFindingFilters } from "@/features/findings/hooks/use-finding-filters";
import { formatLocation, owaspOf, type OwaspEdition } from "@/features/findings/owasp";
import { useProject } from "@/features/projects/api";
import { errorMessage } from "@/lib/api/errors";
import { ENGINES, FINDING_STATUSES, SEVERITIES } from "@/lib/api/types";
import { plural, timeAgo } from "@/lib/format";

const SORT_LABELS: Record<FindingFilters["sort"], string> = {
  severity: "Severity",
  lastSeen: "Last seen",
  firstSeen: "First seen",
};

export function FindingsView({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const { filters, setFilters, reset } = useFindingFilters();
  const findings = useFindings(projectId, filters);
  const [selected, setSelected] = useState<string | null>(null);
  // Inside <Suspense>, this view hydrates after the sidebar may already have loaded the project:
  // keep the server's (read-only) output until hydration is done to avoid a mismatch.
  const hydrated = useHydrated();
  const canEdit = hydrated && project.data?.myRole === "admin";

  const total = findings.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / filters.pageSize));
  const filtered =
    filters.severity.length + filters.engine.length + filters.owasp.length > 0 ||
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
            options={{ filters, standard: filters.owaspEdition === "2021" ? "owasp2021" : "owasp2025" }}
            hint={filtered ? "Lists the findings that match these filters" : undefined}
          />
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <ListFilterIcon className="size-4 text-muted-foreground" aria-hidden="true" />
        <FilterMenu
          label="Severity"
          options={SEVERITIES}
          selected={filters.severity}
          onChange={(severity) => setFilters({ severity })}
          renderOption={(s) => <span className="capitalize">{s}</span>}
        />
        <FilterMenu
          label="Status"
          options={FINDING_STATUSES}
          selected={filters.status}
          onChange={(status) => setFilters({ status })}
          renderOption={statusLabel}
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
          renderOption={(code) => (code === "unmapped" ? "Not mapped" : `${code}:${filters.owaspEdition}`)}
        />
        <Tabs
          value={filters.owaspEdition}
          // Categories differ between editions, so a category filter does not carry over.
          onValueChange={(edition) => setFilters({ owaspEdition: edition as OwaspEdition, owasp: [] })}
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
        <div className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          <span className="hidden sm:inline">Sort by</span>
          <Select value={filters.sort} onValueChange={(sort) => setFilters({ sort: sort as FindingFilters["sort"] })}>
            <SelectTrigger size="sm" className="w-32" aria-label="Sort findings">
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

      {findings.isError ? (
        <ErrorState message={errorMessage(findings.error)} onRetry={() => void findings.refetch()} />
      ) : findings.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : findings.data.items.length === 0 ? (
        <EmptyState
          icon={BugIcon}
          title={filtered ? "No findings match these filters" : "No open findings"}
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
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="w-28">Severity</TableHead>
                <TableHead>Vulnerability</TableHead>
                <TableHead className="hidden md:table-cell">OWASP {filters.owaspEdition}</TableHead>
                <TableHead className="hidden lg:table-cell">Engines</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Last seen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={findings.isPlaceholderData ? "opacity-60" : undefined}>
              {findings.data.items.map((finding) => {
                const location = formatLocation(finding.location);
                return (
                <TableRow
                  key={finding.id}
                  className="cursor-pointer"
                  onClick={() => setSelected(finding.id)}
                >
                  <TableCell>
                    <SeverityBadge severity={finding.severity} />
                  </TableCell>
                  <TableCell>
                    {/* Real button for keyboard and screen-reader users; the row click is a shortcut. */}
                    <button
                      type="button"
                      className="text-left font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelected(finding.id);
                      }}
                    >
                      {formatVulnerabilityType(finding.vulnerabilityType)}
                    </button>
                    <p
                      className="max-w-md truncate font-mono text-xs text-muted-foreground"
                      title={location ?? finding.fingerprint}
                    >
                      {finding.cwe ?? "No CWE"} · {location ?? finding.fingerprint.slice(0, 12)}
                    </p>
                  </TableCell>
                  <TableCell className="hidden max-w-56 truncate text-sm text-muted-foreground md:table-cell">
                    {owaspOf(finding, filters.owaspEdition).label ?? "—"}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <EngineBadges engines={finding.reportingEngines} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={finding.status} />
                  </TableCell>
                  <TableCell className="hidden text-right text-sm text-muted-foreground sm:table-cell">
                    {timeAgo(finding.lastSeenAt)}
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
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
      />
    </div>
  );
}
