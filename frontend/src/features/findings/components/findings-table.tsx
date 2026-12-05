"use client";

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
import { formatLocation, owaspOf, type OwaspEdition } from "@/features/findings/owasp";
import type { Finding } from "@/lib/api/types";
import { timeAgo } from "@/lib/format";

/** The findings table, shared by the findings list and the scan comparison. */
export function FindingsTable({
  items,
  owaspEdition,
  onSelect,
  dimmed = false,
}: {
  items: Finding[];
  owaspEdition: OwaspEdition;
  onSelect: (findingId: string) => void;
  dimmed?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead className="w-28">Severity</TableHead>
            <TableHead>Vulnerability</TableHead>
            <TableHead className="hidden md:table-cell">OWASP {owaspEdition}</TableHead>
            <TableHead className="hidden lg:table-cell">Engines</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Last seen</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={dimmed ? "opacity-60" : undefined}>
          {items.map((finding) => {
            const location = formatLocation(finding.location);
            return (
              <TableRow key={finding.id} className="cursor-pointer" onClick={() => onSelect(finding.id)}>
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
                      onSelect(finding.id);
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
