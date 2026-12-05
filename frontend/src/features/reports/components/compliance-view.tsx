"use client";

import { ExternalLinkIcon, HelpCircleIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { ErrorState, PageHeader } from "@/components/layout/page";
import { ExportMenu } from "./export-menu";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SeverityBadge } from "@/features/findings/components/badges";
import { type Compliance, type ComplianceStandard, useCompliance } from "@/features/reports/api";
import { errorMessage } from "@/lib/api/errors";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";

const STANDARDS: { value: ComplianceStandard; label: string }[] = [
  { value: "owasp2025", label: "OWASP 2025" },
  { value: "owasp2021", label: "OWASP 2021" },
];

/** "CWE-89" -> the MITRE page; anything else -> null (the id comes from the API, but check). */
function cweUrl(id: string): string | null {
  const match = /^CWE-(\d{1,5})$/.exec(id);
  return match ? `https://cwe.mitre.org/data/definitions/${match[1]}.html` : null;
}

/**
 * OWASP Top 10 (2025 by default, or 2021) and CWE breakdown of the open findings (FR-26, plan F7).
 * Category names come from the API: the backend mapping table is the single source of truth.
 */
export function ComplianceView({ orgId, projectId }: { orgId: string; projectId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const standard: ComplianceStandard = params.get("standard") === "owasp2021" ? "owasp2021" : "owasp2025";
  const compliance = useCompliance(projectId, standard);
  const [selected, setSelected] = useState<string | null>(null);
  const findingsBase = `/orgs/${orgId}/projects/${projectId}/findings`;

  const setStandard = (value: ComplianceStandard) => {
    setSelected(null); // categories differ between editions
    router.replace(value === "owasp2025" ? pathname : `${pathname}?standard=${value}`, { scroll: false });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compliance"
        description="Open findings mapped to the OWASP Top 10 and to CWE, from each finding's CWE."
        actions={
          <>
            <Tabs value={standard} onValueChange={(v) => setStandard(v as ComplianceStandard)}>
              <TabsList aria-label="Standard">
                {STANDARDS.map((s) => (
                  <TabsTrigger key={s.value} value={s.value}>
                    {s.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <ExportMenu projectId={projectId} options={{ standard }} />
          </>
        }
      />
      {compliance.isError ? (
        <ErrorState message={errorMessage(compliance.error)} onRetry={() => void compliance.refetch()} />
      ) : compliance.data ? (
        <div className={cn("space-y-6 transition-opacity", compliance.isPlaceholderData && "opacity-60")}>
          <CategoryGrid
            data={compliance.data}
            selected={selected}
            onSelect={setSelected}
            findingsBase={findingsBase}
          />
          <CweTable data={compliance.data} selected={selected} onClear={() => setSelected(null)} />
        </div>
      ) : (
        <div className="space-y-6" aria-busy="true" aria-label="Loading compliance">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 10 }, (_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-xl" />
        </div>
      )}
    </div>
  );
}

function CategoryGrid({
  data,
  selected,
  onSelect,
  findingsBase,
}: {
  data: Compliance;
  selected: string | null;
  onSelect: (code: string | null) => void;
  findingsBase: string;
}) {
  const edition = data.edition;
  const link = (code: string) => `${findingsBase}?owasp=${code}&owaspEdition=${edition}`;
  return (
    <section aria-label={`OWASP Top 10:${edition} categories`} className="space-y-3">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {data.categories.map((c) => {
          const active = selected === c.code;
          const empty = c.count === 0;
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(active ? null : c.code)}
                className={cn(
                  "flex h-full w-full flex-col gap-2 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active && "border-primary ring-1 ring-primary",
                  empty && "opacity-60",
                )}
              >
                <span className="font-mono text-xs text-muted-foreground">{c.id}</span>
                <span className="line-clamp-2 min-h-10 text-sm font-medium leading-5">{c.name}</span>
                <span className="mt-auto flex items-center justify-between gap-2">
                  <span className="text-2xl font-semibold tabular-nums">{c.count}</span>
                  {c.highestSeverity ? <SeverityBadge severity={c.highestSeverity} /> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-sm">
        <span className="flex items-center gap-2">
          <HelpCircleIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>
            <span className="font-medium tabular-nums">{data.unmapped}</span> unmapped:{" "}
            <span className="text-muted-foreground">
              findings without a CWE / OWASP Top 10:{edition} classification
            </span>
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-muted-foreground">
            {plural(data.total, "open finding")}, each counted once
          </span>
          {selected ? (
            <Button asChild size="sm" variant="outline">
              <Link href={link(selected)}>View {selected} findings</Link>
            </Button>
          ) : data.unmapped ? (
            <Button asChild size="sm" variant="ghost">
              <Link href={link("unmapped")}>View unmapped</Link>
            </Button>
          ) : null}
        </span>
      </div>
    </section>
  );
}

function CweTable({ data, selected, onClear }: { data: Compliance; selected: string | null; onClear: () => void }) {
  const rows = selected ? data.cwes.filter((r) => r.category === selected) : data.cwes;
  const names = Object.fromEntries(data.categories.map((c) => [c.code, c.name]));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">CWE breakdown</CardTitle>
        <CardDescription>
          {selected
            ? `Weaknesses in ${selected}:${data.edition} ${names[selected] ?? ""}.`
            : "Every weakness among the open findings."}
          {data.withoutCwe
            ? ` ${plural(data.withoutCwe, "finding")} ${data.withoutCwe === 1 ? "has" : "have"} no CWE.`
            : ""}
        </CardDescription>
        {selected ? (
          <CardAction>
            <Button size="sm" variant="ghost" onClick={onClear}>
              All categories <XIcon />
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">CWE</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="hidden w-24 md:table-cell">OWASP</TableHead>
                <TableHead className="w-20 text-right">Findings</TableHead>
                <TableHead className="hidden w-28 sm:table-cell">Highest</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const url = cweUrl(row.id);
                return (
                  <TableRow key={`${row.id}-${row.category ?? "none"}`}>
                    <TableCell className="font-mono text-xs">
                      {url ? (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          {row.id}
                          <ExternalLinkIcon className="size-3" aria-hidden="true" />
                          <span className="sr-only">(opens cwe.mitre.org)</span>
                        </a>
                      ) : (
                        row.id
                      )}
                    </TableCell>
                    <TableCell className="whitespace-normal text-sm">{row.name ?? "—"}</TableCell>
                    <TableCell className="hidden font-mono text-xs md:table-cell">
                      {row.category ? `${row.category}:${data.edition}` : "unmapped"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <SeverityBadge severity={row.highestSeverity} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {data.total === 0 ? "No open findings yet." : "No weaknesses with a CWE in this category."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
