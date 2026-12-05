"use client";

import type { KeyboardEvent } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EngineBadges,
  SeverityBadge,
  StatusBadge,
  formatVulnerabilityType,
} from "@/features/findings/components/badges";
import {
  formatLocation,
  owaspOf,
  type OwaspEdition,
} from "@/features/findings/owasp";
import type { Finding } from "@/lib/api/types";
import { timeAgo } from "@/lib/format";

/** Arrow keys (or j/k) move between findings; Enter opens the focused one. */
function moveFocus(event: KeyboardEvent<HTMLTableSectionElement>) {
  const keys: Record<string, number> = {
    ArrowDown: 1,
    j: 1,
    ArrowUp: -1,
    k: -1,
  };
  const step = keys[event.key];
  if (!step || !(event.target instanceof HTMLButtonElement)) return;
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      "[data-finding-button]",
    ),
  );
  const next = buttons[buttons.indexOf(event.target) + step];
  if (next) {
    event.preventDefault();
    next.focus();
  }
}

/** The findings table, shared by the findings list and the scan comparison. */
export function FindingsTable({
  items,
  owaspEdition,
  onSelect,
  dimmed = false,
  selectedId = null,
  checked,
  onCheckedChange,
}: {
  items: Finding[];
  owaspEdition: OwaspEdition;
  onSelect: (findingId: string) => void;
  dimmed?: boolean;
  /** The finding open in the detail panel, highlighted in the list. */
  selectedId?: string | null;
  /** Ticked findings for bulk actions; the checkbox column shows only when this is given. */
  checked?: ReadonlySet<string>;
  onCheckedChange?: (next: Set<string>) => void;
}) {
  const selectable = checked !== undefined && onCheckedChange !== undefined;
  const tickedOnPage = selectable ? items.filter((f) => checked.has(f.id)).length : 0;
  const toggle = (id: string, on: boolean) => {
    if (!selectable) return;
    const next = new Set(checked);
    if (on) next.add(id);
    else next.delete(id);
    onCheckedChange(next);
  };
  const toggleAll = (on: boolean) => {
    if (!selectable) return;
    const next = new Set(checked);
    for (const f of items) {
      if (on) next.add(f.id);
      else next.delete(f.id);
    }
    onCheckedChange(next);
  };
  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-xs dark:shadow-none">
      <Table>
        <TableHeader>
          <TableRow>
            {selectable ? (
              <TableHead className="w-10 pr-0">
                <Checkbox
                  aria-label="Select all findings on this page"
                  checked={
                    tickedOnPage === 0
                      ? false
                      : tickedOnPage === items.length
                        ? true
                        : "indeterminate"
                  }
                  onCheckedChange={(value) => toggleAll(value === true)}
                />
              </TableHead>
            ) : null}
            <TableHead className="w-28">Severity</TableHead>
            <TableHead>Vulnerability</TableHead>
            <TableHead className="hidden md:table-cell">
              OWASP {owaspEdition}
            </TableHead>
            <TableHead className="hidden lg:table-cell">Engines</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden text-right sm:table-cell">
              Last seen
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody
          className={dimmed ? "opacity-60" : undefined}
          onKeyDown={moveFocus}
        >
          {items.map((finding) => {
            const location = formatLocation(finding.location);
            return (
              <TableRow
                key={finding.id}
                data-state={finding.id === selectedId ? "selected" : undefined}
                className="cursor-pointer focus-within:bg-muted/50"
                onClick={() => onSelect(finding.id)}
              >
                {selectable ? (
                  <TableCell className="pr-0" onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select ${formatVulnerabilityType(finding.vulnerabilityType)}`}
                      checked={checked.has(finding.id)}
                      onCheckedChange={(value) => toggle(finding.id, value === true)}
                    />
                  </TableCell>
                ) : null}
                <TableCell>
                  <SeverityBadge severity={finding.severity} />
                </TableCell>
                <TableCell>
                  {/* Real button for keyboard and screen-reader users; the row click is a shortcut. */}
                  <button
                    type="button"
                    data-finding-button=""
                    className="text-left font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(finding.id);
                    }}
                  >
                    {formatVulnerabilityType(finding.vulnerabilityType)}
                  </button>
                  <p
                    className="max-w-md truncate font-mono text-xs text-muted-foreground"
                    title={location ?? finding.fingerprint}
                  >
                    {finding.cwe ?? "No CWE"} ·{" "}
                    {location ?? finding.fingerprint.slice(0, 12)}
                  </p>
                </TableCell>
                <TableCell className="hidden max-w-56 truncate text-sm text-muted-foreground md:table-cell">
                  {owaspOf(finding, owaspEdition).label ?? "—"}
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
  );
}
