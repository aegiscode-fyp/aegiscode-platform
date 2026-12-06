import type { AuditAction, AuditEvent } from "@/features/audit/api";
import { formatVulnerabilityType } from "@/features/findings/components/badges";
import { plural } from "@/lib/format";

/** Groups for the filter: which actions each one shows. */
export const AUDIT_GROUPS: { id: string; label: string; actions: AuditAction[] }[] = [
  { id: "all", label: "All activity", actions: [] },
  {
    id: "members",
    label: "Members and invitations",
    actions: [
      "member.added",
      "member.role_changed",
      "member.removed",
      "member.left",
      "invitation.created",
      "invitation.revoked",
      "invitation.accepted",
      "invitation.declined",
    ],
  },
  {
    id: "projects",
    label: "Projects and API keys",
    actions: ["project.created", "project.updated", "project.deleted", "api_key.created", "api_key.revoked", "org.renamed"],
  },
  { id: "findings", label: "Finding status changes", actions: ["finding.status_changed"] },
];

const STATUS: Record<string, string> = { open: "open", confirmed: "confirmed", dismissed: "dismissed", fixed: "fixed" };

function text(value: unknown, fallback = "—"): string {
  return typeof value === "string" && value ? value : typeof value === "number" ? String(value) : fallback;
}

function count(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function vulnerability(value: unknown): string {
  return typeof value === "string" && value ? formatVulnerabilityType(value) : "a finding";
}

/** A plain-text sentence for an entry (rendered as text, never as HTML). */
export function describeAuditEvent(event: AuditEvent): string {
  const d = event.details;
  const member = text(d.member ?? d.member_email, "a member");
  switch (event.action) {
    case "org.renamed":
      return `renamed the organization from “${text(d.old_name)}” to “${text(d.new_name)}”`;
    case "member.added":
      return `added ${member} as ${text(d.role)}`;
    case "member.role_changed":
      return `changed ${member}'s role from ${text(d.old_role)} to ${text(d.new_role)}`;
    case "member.removed":
      return `removed ${member} (${text(d.role)})`;
    case "member.left":
      return d.reason === "account_deleted"
        ? "left the organization (deleted their account)"
        : "left the organization";
    case "invitation.created":
      return `invited ${text(d.email)} as ${text(d.role)}`;
    case "invitation.revoked":
      return `revoked the invitation for ${text(d.email)}`;
    case "invitation.accepted":
      return `joined by invitation as ${text(d.role)}`;
    case "invitation.declined":
      return `declined the invitation for ${text(d.email)} (${text(d.role)})`;
    case "project.created":
      return `created project ${text(d.project)}`;
    case "project.updated":
      return d.old_name
        ? `renamed project ${text(d.old_name)} to ${text(d.project)}`
        : `updated the description of ${text(d.project)}`;
    case "project.deleted":
      return `deleted project ${text(d.project)} with ${plural(count(d.findings), "finding")} and ${plural(
        count(d.scans),
        "scan",
      )}`;
    case "api_key.created":
      return `created a new API key (${text(d.prefix)}) for ${text(d.project)}`;
    case "api_key.revoked":
      return `revoked the API key of ${text(d.project)}`;
    case "finding.status_changed":
      return `marked ${vulnerability(d.vulnerability_type)} (${text(d.severity)}) as ${
        STATUS[text(d.new_status)] ?? text(d.new_status)
      } (was ${STATUS[text(d.old_status)] ?? text(d.old_status)})`;
    default:
      return String(event.action);
  }
}
