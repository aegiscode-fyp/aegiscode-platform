"use client";

import { ChevronDownIcon, XIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useChangeFindingsStatus } from "@/features/findings/api";
import { statusLabel } from "@/features/findings/components/badges";
import { errorMessage } from "@/lib/api/errors";
import type { FindingStatus } from "@/lib/api/types";
import { plural } from "@/lib/format";

// "Fixed" is normally set by the scanner, but an admin may record a fix it cannot see.
const TARGETS: FindingStatus[] = ["confirmed", "dismissed", "fixed", "open"];

/** Shown above the findings table while findings are ticked: one status for all of them. */
export function BulkStatusBar({
  projectId,
  ids,
  onDone,
}: {
  projectId: string;
  ids: string[];
  onDone: () => void;
}) {
  const change = useChangeFindingsStatus(projectId);

  const apply = (status: FindingStatus) =>
    change.mutate(
      { ids, status },
      {
        onSuccess: ({ updated, unchanged }) => {
          toast.success(
            `${plural(updated, "finding")} marked as ${statusLabel(status).toLowerCase()}` +
              (unchanged ? ` (${unchanged} already were)` : ""),
          );
          onDone();
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );

  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm"
    >
      <span className="font-medium tabular-nums" aria-live="polite">
        {ids.length} selected
      </span>
      <div className="ml-auto flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" disabled={change.isPending}>
              {change.isPending ? "Saving…" : "Change status"}
              <ChevronDownIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Mark {plural(ids.length, "finding")} as</DropdownMenuLabel>
            {TARGETS.map((status) => (
              <DropdownMenuItem key={status} onSelect={() => apply(status)}>
                {statusLabel(status)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" variant="ghost" onClick={onDone} disabled={change.isPending}>
          <XIcon /> Clear
        </Button>
      </div>
    </div>
  );
}
