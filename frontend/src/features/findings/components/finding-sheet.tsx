"use client";

import { CopyIcon, LoaderCircleIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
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
import { FINDING_STATUSES, type FindingDetail, type FindingStatus } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";

export function FindingSheet({
  projectId,
  findingId,
  canEdit,
  onClose,
}: {
  projectId: string;
  findingId: string | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const finding = useFinding(projectId, findingId);

  return (
    <Sheet open={findingId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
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
            <SheetDescription className="text-destructive">{errorMessage(finding.error)}</SheetDescription>
          </SheetHeader>
        ) : (
          <div className="space-y-4 p-4">
            <SheetHeader className="p-0">
              <SheetTitle>
                <Skeleton className="h-6 w-48" />
              </SheetTitle>
              <SheetDescription className="sr-only">Loading finding</SheetDescription>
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

  const copyFingerprint = async () => {
    try {
      await navigator.clipboard.writeText(finding.fingerprint);
      toast.success("Fingerprint copied");
    } catch {
      toast.error("Could not copy. Select the text and copy it manually.");
    }
  };

  const save = () =>
    change.mutate(
      { findingId: finding.id, status, note: note.trim() },
      { onSuccess: () => toast.success(`Marked as ${statusLabel(status).toLowerCase()}`) },
    );

  return (
    <>
      <SheetHeader className="gap-3 border-b">
        <div className="flex items-center gap-2">
          <SeverityBadge severity={finding.severity} />
          <StatusBadge status={finding.status} />
        </div>
        <SheetTitle className="text-lg">{formatVulnerabilityType(finding.vulnerabilityType)}</SheetTitle>
        <SheetDescription className="flex flex-col gap-0.5">
          {finding.owaspLabel || finding.owaspLabel2025 ? (
            <>
              <span>{finding.owaspLabel2025 ?? "Not mapped in OWASP Top 10:2025"}</span>
              <span>{finding.owaspLabel ?? "Not mapped in OWASP Top 10:2021"}</span>
            </>
          ) : (
            "Not mapped to an OWASP Top 10 category"
          )}
        </SheetDescription>
      </SheetHeader>

      <div className="space-y-6 p-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Item label="CWE">{finding.cwe ?? "—"}</Item>
          <Item label="Confidence">
            {finding.confidenceScore === null ? "—" : `${Math.round(finding.confidenceScore * 100)}%`}
          </Item>
          <Item label="Engines">
            <EngineBadges engines={finding.reportingEngines} />
          </Item>
          <Item label="Seen in scans">{finding.timesSeen}</Item>
          {finding.location ? (
            <div className="col-span-2 space-y-1">
              <dt className="text-xs text-muted-foreground">Location</dt>
              <dd>
                <code className="block rounded bg-muted px-2 py-1 font-mono text-xs break-all">
                  {formatLocation(finding.location)}
                </code>
              </dd>
            </div>
          ) : null}
          {finding.ruleIds.length ? (
            <div className="col-span-2 space-y-1">
              <dt className="text-xs text-muted-foreground">Rules</dt>
              <dd className="flex flex-wrap gap-1.5">
                {finding.ruleIds.map((rule) => (
                  <code key={rule} className="rounded border px-1.5 py-0.5 font-mono text-xs break-all">
                    {rule}
                  </code>
                ))}
              </dd>
            </div>
          ) : null}
          <Item label="First seen">{formatDateTime(finding.firstSeenAt)}</Item>
          <Item label="Last seen">{formatDateTime(finding.lastSeenAt)}</Item>
          <div className="col-span-2 space-y-1">
            <dt className="text-xs text-muted-foreground">Fingerprint</dt>
            <dd className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 font-mono text-xs">
                {finding.fingerprint}
              </code>
              <Button variant="ghost" size="icon-sm" aria-label="Copy fingerprint" onClick={copyFingerprint}>
                <CopyIcon />
              </Button>
            </dd>
          </div>
        </dl>

        <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
          Zero-upload: the scanner sends only where the issue is (a project-relative file and line, or
          an endpoint and parameter name). The code, messages and request data stay on the
          developer&apos;s machine.
          {isHashed(finding.location?.file) || isHashed(finding.location?.endpoint)
            ? " This scan ran in strict mode, so the path is hidden: use the fingerprint to find it in the local scanner report."
            : null}
        </p>

        {canEdit ? (
          <>
            <Separator />
            <div className="space-y-3">
              <h3 className="text-sm font-medium">Triage</h3>
              <Field>
                <FieldLabel htmlFor="finding-status">Status</FieldLabel>
                <Select value={status} onValueChange={(v) => setStatus(v as FindingStatus)}>
                  <SelectTrigger id="finding-status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FINDING_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {statusLabel(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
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
                <FieldDescription>Optional, up to 280 characters. Visible to your team.</FieldDescription>
              </Field>
              {change.error ? (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessage(change.error)}
                </p>
              ) : null}
              <Button onClick={save} disabled={change.isPending || status === finding.status}>
                {change.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
                Update status
              </Button>
            </div>
          </>
        ) : null}

        <Separator />
        <div className="space-y-3">
          <h3 className="text-sm font-medium">History</h3>
          <ol className="relative space-y-4 border-l pl-4">
            {/* The API returns history newest first. */}
            {finding.statusHistory.map((entry, index) => (
              <li key={`${entry.changedAt}-${index}`} className="text-sm">
                <span className="absolute -left-1 mt-1.5 size-2 rounded-full bg-primary" aria-hidden="true" />
                <p>
                  {entry.fromStatus ? (
                    <>
                      {statusLabel(entry.fromStatus)} → <strong>{statusLabel(entry.toStatus)}</strong>
                    </>
                  ) : (
                    <>
                      First detected as <strong>{statusLabel(entry.toStatus)}</strong>
                    </>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(entry.changedAt)} · {entry.changedByName ?? "Scanner"}
                </p>
                {entry.note ? (
                  <p className="mt-1 rounded bg-muted px-2 py-1 text-xs">{entry.note}</p>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
