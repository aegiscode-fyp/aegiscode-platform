"use client";

import {
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  LoaderCircleIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useChangeFindingStatus, useFinding } from "@/features/findings/api";
import {
  EngineBadges,
  SeverityBadge,
  StatusBadge,
  formatVulnerabilityType,
  statusLabel,
} from "@/features/findings/components/badges";
import { formatLocation, isHashed } from "@/features/findings/owasp";
import { errorMessage } from "@/lib/api/errors";
import {
  FINDING_STATUSES,
  type FindingDetail,
  type FindingStatus,
} from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export function FindingSheet({
  projectId,
  findingId,
  canEdit,
  onClose,
  siblings = [],
  onNavigate,
}: {
  projectId: string;
  findingId: string | null;
  canEdit: boolean;
  onClose: () => void;
  /** Ids of the findings in the visible list, in order, for previous/next. */
  siblings?: string[];
  onNavigate?: (findingId: string) => void;
}) {
  const finding = useFinding(projectId, findingId);
  const index = findingId ? siblings.indexOf(findingId) : -1;
  const previous = index > 0 ? siblings[index - 1] : undefined;
  const next =
    index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : undefined;

  // j/k or arrow keys step through the list, except while typing a note or using a menu.
  useEffect(() => {
    if (!findingId || !onNavigate) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, [role=listbox], [role=menu], [role=radiogroup]",
        )
      )
        return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const to =
        event.key === "j" || event.key === "ArrowDown"
          ? next
          : event.key === "k" || event.key === "ArrowUp"
            ? previous
            : undefined;
      if (to) {
        event.preventDefault();
        onNavigate(to);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [findingId, next, previous, onNavigate]);

  return (
    <Sheet
      open={findingId !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        {onNavigate && index >= 0 ? (
          <div className="flex items-center gap-1 border-b px-4 py-2 pr-12 text-xs text-muted-foreground">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Previous finding"
              disabled={!previous}
              onClick={() => previous && onNavigate(previous)}
            >
              <ChevronUpIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Next finding"
              disabled={!next}
              onClick={() => next && onNavigate(next)}
            >
              <ChevronDownIcon />
            </Button>
            <span className="tabular-nums">
              {index + 1} of {siblings.length}
            </span>
            <span className="ml-auto hidden sm:inline">
              <kbd className="rounded border bg-muted px-1 font-mono">j</kbd> /{" "}
              <kbd className="rounded border bg-muted px-1 font-mono">k</kbd> to
              move
            </span>
          </div>
        ) : null}
        {finding.data ? (
          <FindingDetails
            key={`${finding.data.id}-${finding.data.status}`}
            finding={finding.data}
            projectId={projectId}
            canEdit={canEdit}
          />
        ) : finding.isError ? (
          <SheetHeader>
            <SheetTitle>Finding</SheetTitle>
            <SheetDescription className="text-destructive">
              {errorMessage(finding.error)}
            </SheetDescription>
          </SheetHeader>
        ) : (
          <div className="space-y-4 p-4">
            <SheetHeader className="p-0">
              <SheetTitle>
                <Skeleton className="h-6 w-48" />
              </SheetTitle>
              <SheetDescription className="sr-only">
                Loading finding
              </SheetDescription>
            </SheetHeader>
            <Skeleton className="h-24" />
            <Skeleton className="h-40" />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function FindingDetails({
  finding,
  projectId,
  canEdit,
}: {
  finding: FindingDetail;
  projectId: string;
  canEdit: boolean;
}) {
  const change = useChangeFindingStatus(projectId);
  const [status, setStatus] = useState<FindingStatus>(finding.status);
  const [note, setNote] = useState("");

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied`);
    } catch {
      toast.error("Could not copy. Select the text and copy it manually.");
    }
  };

  const save = () =>
    change.mutate(
      { findingId: finding.id, status, note: note.trim() },
      {
        onSuccess: () =>
          toast.success(`Marked as ${statusLabel(status).toLowerCase()}`),
      },
    );
  const location = formatLocation(finding.location);
  const hashed =
    isHashed(finding.location?.file) || isHashed(finding.location?.endpoint);

  return (
    <>
      <SheetHeader className="gap-2.5 border-b px-5 py-4">
        <div className="flex items-center gap-3">
          <SeverityBadge severity={finding.severity} />
          <StatusBadge status={finding.status} />
        </div>
        <SheetTitle className="text-lg leading-snug font-semibold">
          {formatVulnerabilityType(finding.vulnerabilityType)}
        </SheetTitle>
        <SheetDescription className="font-mono text-xs break-all">
          {location ?? "No location reported"}
        </SheetDescription>
      </SheetHeader>

      <div className="space-y-6 px-5 py-5">
        <dl className="divide-y rounded-md border text-sm">
          <Item label="OWASP 2025">
            {finding.owaspLabel2025 ?? <Muted>Not mapped</Muted>}
          </Item>
          <Item label="OWASP 2021">
            {finding.owaspLabel ?? <Muted>Not mapped</Muted>}
          </Item>
          <Item label="CWE">
            {finding.cwe ? (
              <a
                className="underline-offset-4 hover:underline"
                href={`https://cwe.mitre.org/data/definitions/${finding.cwe.replace(/^CWE-/, "")}.html`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {finding.cwe}
              </a>
            ) : (
              <Muted>None</Muted>
            )}
          </Item>
          <Item label="Engines">
            <EngineBadges engines={finding.reportingEngines} />
          </Item>
          <Item label="Confidence">
            {finding.confidenceScore === null ? (
              <Muted>Not reported</Muted>
            ) : (
              `${Math.round(finding.confidenceScore * 100)}%`
            )}
          </Item>
          <Item label="Seen in">
            {finding.timesSeen === 1 ? "1 scan" : `${finding.timesSeen} scans`}
          </Item>
          <Item label="First seen">{formatDateTime(finding.firstSeenAt)}</Item>
          <Item label="Last seen">{formatDateTime(finding.lastSeenAt)}</Item>
          {finding.ruleIds.length ? (
            <Item label="Rules">
              <span className="flex flex-wrap justify-end gap-1">
                {finding.ruleIds.map((rule) => (
                  <code
                    key={rule}
                    className="rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[0.6875rem] break-all"
                  >
                    {rule}
                  </code>
                ))}
              </span>
            </Item>
          ) : null}
          <Item label="Fingerprint">
            <span className="flex min-w-0 items-center justify-end gap-1">
              <code
                className="min-w-0 truncate font-mono text-xs"
                title={finding.fingerprint}
              >
                {finding.fingerprint.slice(0, 16)}…
              </code>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Copy fingerprint"
                onClick={() => void copy(finding.fingerprint, "Fingerprint")}
              >
                <CopyIcon />
              </Button>
            </span>
          </Item>
          {location ? (
            <Item label="Location">
              <span className="flex min-w-0 items-center justify-end gap-1">
                <code
                  className="min-w-0 truncate font-mono text-xs"
                  title={location}
                >
                  {location}
                </code>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Copy location"
                  onClick={() => void copy(location, "Location")}
                >
                  <CopyIcon />
                </Button>
              </span>
            </Item>
          ) : null}
        </dl>

        <p className="flex gap-2 text-xs text-muted-foreground">
          <ShieldCheckIcon
            className="mt-px size-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>
            Zero-upload: only the location reaches the platform. Code, messages
            and request data stay on the developer&apos;s machine.
            {hashed
              ? " This scan ran in strict mode, so the path is hidden: use the fingerprint to find it in the local scanner report."
              : null}
          </span>
        </p>

        {canEdit ? (
          <section className="space-y-3" aria-labelledby="triage-heading">
            <h3 id="triage-heading" className="text-sm font-semibold">
              Triage
            </h3>
            <div
              role="radiogroup"
              aria-label="Status"
              className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
            >
              {FINDING_STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={status === s}
                  onClick={() => setStatus(s)}
                  className={cn(
                    "flex h-9 items-center justify-center gap-1.5 rounded-md border text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    status === s
                      ? "border-foreground/40 bg-accent font-medium"
                      : "bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  {statusLabel(s)}
                  {s === finding.status ? (
                    <>
                      <span
                        className="size-1.5 rounded-full bg-foreground/50"
                        aria-hidden="true"
                      />
                      <span className="sr-only">(current)</span>
                    </>
                  ) : null}
                </button>
              ))}
            </div>
            <Field>
              <FieldLabel htmlFor="finding-note">Note</FieldLabel>
              <Textarea
                id="finding-note"
                rows={2}
                maxLength={280}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Why? e.g. false positive: input is validated upstream"
              />
              <FieldDescription>
                Optional, up to 280 characters. Visible to your team.
              </FieldDescription>
            </Field>
            {change.error ? (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage(change.error)}
              </p>
            ) : null}
            <Button
              onClick={save}
              disabled={change.isPending || status === finding.status}
            >
              {change.isPending ? (
                <LoaderCircleIcon className="animate-spin" />
              ) : null}
              {status === finding.status
                ? "Choose a new status"
                : `Mark as ${statusLabel(status).toLowerCase()}`}
            </Button>
          </section>
        ) : null}

        <section className="space-y-3" aria-labelledby="history-heading">
          <h3 id="history-heading" className="text-sm font-semibold">
            History
          </h3>
          <ol className="space-y-0">
            {/* The API returns history newest first. */}
            {finding.statusHistory.map((entry, index) => (
              <li
                key={`${entry.changedAt}-${index}`}
                className="relative flex gap-3 pb-4 text-sm last:pb-0"
              >
                {index < finding.statusHistory.length - 1 ? (
                  <span
                    className="absolute top-4 left-[3.5px] h-full w-px bg-border"
                    aria-hidden="true"
                  />
                ) : null}
                <span
                  className={cn(
                    "relative mt-1.5 size-2 shrink-0 rounded-full",
                    HISTORY_DOT[entry.toStatus],
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p>
                    <span className="font-medium">
                      {entry.changedByName ?? "Scanner"}
                    </span>{" "}
                    {entry.fromStatus ? (
                      <>
                        changed {statusLabel(entry.fromStatus).toLowerCase()} to{" "}
                        <span className="font-medium">
                          {statusLabel(entry.toStatus).toLowerCase()}
                        </span>
                      </>
                    ) : (
                      <>
                        first detected it as{" "}
                        <span className="font-medium">
                          {statusLabel(entry.toStatus).toLowerCase()}
                        </span>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(entry.changedAt)}
                  </p>
                  {entry.note ? (
                    <p className="mt-1.5 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs">
                      {entry.note}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

const HISTORY_DOT: Record<FindingStatus, string> = {
  open: "bg-sev-high",
  confirmed: "bg-sev-critical",
  dismissed: "bg-muted-foreground/50",
  fixed: "bg-success",
};

function Muted({ children }: { children: React.ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

function Item({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}
