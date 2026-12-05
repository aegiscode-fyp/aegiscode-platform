"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

import type { FindingFilters } from "@/features/findings/api";
import { OWASP_EDITIONS, type OwaspEdition } from "@/features/findings/owasp";
import { ENGINES, FINDING_STATUSES, SEVERITIES } from "@/lib/api/types";
import { isObjectId } from "@/lib/format";

export const OWASP_CODES = [
  "A01", "A02", "A03", "A04", "A05", "A06", "A07", "A08", "A09", "A10", "unmapped",
] as const;
// Same rules as the API: anything else in the URL is dropped, not sent.
const TYPE_RE = /^[a-z0-9][a-z0-9-]{0,127}$/;
const CWE_RE = /^(CWE-[1-9][0-9]{0,4}|none)$/;
export const SEARCH_MAX_LENGTH = 200;
const SORTS = ["severity", "lastSeen", "firstSeen"] as const;
const PAGE_SIZE = 25;

/** Keep only values from a fixed allow-list (URL input is untrusted). */
function pick<T extends string>(values: string[], allowed: readonly T[]): T[] {
  return [...new Set(values)].filter((v): v is T => (allowed as readonly string[]).includes(v));
}

function matching(values: string[], re: RegExp, max = 20): string[] {
  return [...new Set(values)].filter((v) => re.test(v)).slice(0, max);
}

/** Findings filters stored in the URL so views can be shared and linked to. */
export function useFindingFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useMemo<FindingFilters>(() => {
    const page = Number.parseInt(params.get("page") ?? "1", 10);
    const sort = params.get("sort");
    const edition = params.get("owaspEdition");
    return {
      severity: pick(params.getAll("severity"), SEVERITIES),
      status: params.has("status") ? pick(params.getAll("status"), FINDING_STATUSES) : ["open", "confirmed"],
      engine: pick(params.getAll("engine"), ENGINES),
      owasp: pick(params.getAll("owasp"), OWASP_CODES),
      owaspEdition: (OWASP_EDITIONS as readonly string[]).includes(edition ?? "")
        ? (edition as OwaspEdition)
        : "2025", // plan F7: 2025 is the default edition
      type: matching(params.getAll("type"), TYPE_RE),
      cwe: matching(params.getAll("cwe"), CWE_RE),
      q: (params.get("q") ?? "").slice(0, SEARCH_MAX_LENGTH),
      scan: isObjectId(params.get("scan") ?? "") ? params.get("scan") : null,
      sort: (SORTS as readonly string[]).includes(sort ?? "") ? (sort as FindingFilters["sort"]) : "severity",
      page: Number.isFinite(page) && page >= 1 && page <= 10_000 ? page : 1,
      pageSize: PAGE_SIZE,
    };
  }, [params]);

  const setFilters = useCallback(
    (patch: Partial<FindingFilters>) => {
      const next = { ...filters, page: 1, ...patch };
      const search = new URLSearchParams();
      next.severity.forEach((v) => search.append("severity", v));
      // "status" is always written so that an empty choice means "all statuses".
      if (next.status.length) next.status.forEach((v) => search.append("status", v));
      else search.append("status", "all");
      next.engine.forEach((v) => search.append("engine", v));
      next.owasp.forEach((v) => search.append("owasp", v));
      if (next.owaspEdition !== "2025") search.set("owaspEdition", next.owaspEdition);
      next.type.forEach((v) => search.append("type", v));
      next.cwe.forEach((v) => search.append("cwe", v));
      if (next.q.trim()) search.set("q", next.q);
      if (next.scan) search.set("scan", next.scan);
      if (next.sort !== "severity") search.set("sort", next.sort);
      if (next.page > 1) search.set("page", String(next.page));
      router.replace(`${pathname}?${search.toString()}`, { scroll: false });
    },
    [filters, pathname, router],
  );

  // Resetting the filters keeps the chosen OWASP edition: it is a view setting, not a filter.
  const reset = useCallback(
    () =>
      router.replace(
        filters.owaspEdition === "2025" ? pathname : `${pathname}?owaspEdition=${filters.owaspEdition}`,
        { scroll: false },
      ),
    [filters.owaspEdition, pathname, router],
  );

  return { filters, setFilters, reset };
}
