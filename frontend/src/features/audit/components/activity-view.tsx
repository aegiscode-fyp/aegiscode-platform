"use client";

import { ChevronLeftIcon, ChevronRightIcon, ScrollTextIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { LockedIllustration, TimelineIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AUDIT_PAGE_SIZE, useAuditLog, type AuditEvent } from "@/features/audit/api";
import { AUDIT_GROUPS, describeAuditEvent } from "@/features/audit/describe";
import { useOrganization } from "@/features/orgs/api";
import { useHydrated } from "@/hooks/use-hydrated";
import { errorMessage } from "@/lib/api/errors";
import { formatDateTime, timeAgo } from "@/lib/format";

function actorName(event: AuditEvent): string {
  if (event.actor) return event.actor.name;
  if (event.actorRemoved) return "A former user";
  // Declined from the emailed link, possibly without an account.
  return event.action === "invitation.declined" ? "The invited person" : "AegisCode";
}

/** Who changed what in the organization (plan B6 audit_log). Admins only. */
export function ActivityView({ orgId }: { orgId: string }) {
  const org = useOrganization(orgId);
  const hydrated = useHydrated();
  const isAdmin = hydrated && org.data?.myRole === "admin";
  const [group, setGroup] = useState("all");
  const [page, setPage] = useState(1);
  const actions = AUDIT_GROUPS.find((g) => g.id === group)?.actions ?? [];
  const log = useAuditLog(orgId, actions, page, isAdmin);
  const total = log.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity"
        description="Who changed what in this organization, newest first. Entries are kept for one year."
        actions={
          isAdmin ? (
            <Select
              value={group}
              onValueChange={(value) => {
                setGroup(value);
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-56" aria-label="Filter activity">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {AUDIT_GROUPS.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null
        }
      />

      {org.isPending || !hydrated ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : !isAdmin ? (
        <EmptyState
          icon={ScrollTextIcon}
          illustration={<LockedIllustration />}
          title="Only admins can see the activity log"
          description="Ask an admin of this organization if you need to know who changed something."
        />
      ) : log.isError ? (
        <ErrorState message={errorMessage(log.error)} onRetry={() => void log.refetch()} />
      ) : log.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : log.data.items.length === 0 ? (
        <EmptyState icon={ScrollTextIcon} illustration={<TimelineIllustration />} title="No activity yet" description="Changes made by admins appear here." />
      ) : (
        <ol className={`divide-y rounded-xl border ${log.isPlaceholderData ? "opacity-60" : ""}`}>
          {log.data.items.map((event) => (
            <li key={event.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
              <Tooltip>
                <TooltipTrigger className="w-28 shrink-0 text-left text-sm text-muted-foreground">
                  {timeAgo(event.at)}
                </TooltipTrigger>
                <TooltipContent>{formatDateTime(event.at)}</TooltipContent>
              </Tooltip>
              <div className="min-w-0 flex-1 text-sm">
                <p className="break-words">
                  <span className="font-medium">{actorName(event)}</span> {describeAuditEvent(event)}
                </p>
                {typeof event.details.note === "string" && event.details.note ? (
                  <p className="mt-0.5 break-words text-muted-foreground">“{event.details.note}”</p>
                ) : null}
              </div>
              {event.projectId && event.projectName ? (
                <Link
                  href={`/orgs/${orgId}/projects/${event.projectId}`}
                  className="shrink-0 truncate text-xs text-muted-foreground underline-offset-4 hover:underline sm:max-w-48"
                >
                  {event.projectName}
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      {isAdmin && total > AUDIT_PAGE_SIZE ? (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {page} of {pages}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeftIcon /> Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRightIcon />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
