/** Activity (audit log): admins only, readable sentences, user text shown as text. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { AuditEvent } from "@/features/audit/api";

const useAuditLog = vi.fn();
let role = "admin";
vi.mock("@/features/orgs/api", () => ({
  useOrganization: () => ({ isPending: false, data: { myRole: role } }),
}));
vi.mock("@/features/audit/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/audit/api")>()),
  useAuditLog: (...args: unknown[]) => useAuditLog(...args),
}));

const { ActivityView } = await import("@/features/audit/components/activity-view");
const { describeAuditEvent } = await import("@/features/audit/describe");

const ORG = "c".repeat(24);

function event(action: AuditEvent["action"], details: AuditEvent["details"], extra: Partial<AuditEvent> = {}): AuditEvent {
  return {
    id: Math.random().toString(16).slice(2).padEnd(24, "0"),
    at: "2026-12-05T10:00:00Z",
    action,
    actor: { id: "d".repeat(24), name: "Alice" },
    actorRemoved: false,
    projectId: null,
    projectName: null,
    details,
    ...extra,
  };
}

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <ActivityView orgId={ORG} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

describe("describeAuditEvent", () => {
  it("writes a sentence for each kind of entry", () => {
    expect(describeAuditEvent(event("member.role_changed", { member: "Bob", old_role: "viewer", new_role: "admin" }))).toBe(
      "changed Bob's role from viewer to admin",
    );
    expect(describeAuditEvent(event("project.deleted", { project: "shop", findings: 12, scans: 3 }))).toBe(
      "deleted project shop with 12 findings and 3 scans",
    );
    expect(describeAuditEvent(event("project.deleted", { project: "shop", findings: 1, scans: 1 }))).toBe(
      "deleted project shop with 1 finding and 1 scan",
    );
    expect(
      describeAuditEvent(
        event("finding.status_changed", {
          vulnerability_type: "sql-injection",
          severity: "critical",
          old_status: "open",
          new_status: "dismissed",
        }),
      ),
    ).toBe("marked SQL injection (critical) as dismissed (was open)");
    expect(describeAuditEvent(event("api_key.created", { project: "shop", prefix: "aegis_ab12cd34_…" }))).toContain(
      "aegis_ab12cd34_…",
    );
  });
});

describe("ActivityView", () => {
  beforeEach(() => {
    role = "admin";
    useAuditLog.mockReset();
  });

  it("lists entries with actor, sentence, note and project link; user text stays text", () => {
    useAuditLog.mockReturnValue({
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      data: {
        total: 2,
        items: [
          event(
            "finding.status_changed",
            { vulnerability_type: "xss", severity: "high", old_status: "open", new_status: "dismissed", note: '<img src=x onerror="alert(1)">' },
            { projectId: "e".repeat(24), projectName: "shop" },
          ),
          event("member.left", {}, { actor: null, actorRemoved: true }),
        ],
      },
    });
    const { container } = show();
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText(/<img src=x onerror/)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("link", { name: "shop" })).toHaveAttribute("href", `/orgs/${ORG}/projects/${"e".repeat(24)}`);
    expect(screen.getByText("A former user")).toBeInTheDocument();
  });

  it("tells non-admins the log is for admins and does not load it", () => {
    role = "viewer";
    useAuditLog.mockReturnValue({ isError: false, isPending: true });
    show();
    expect(screen.getByText("Only admins can see the activity log")).toBeInTheDocument();
    expect(useAuditLog).toHaveBeenLastCalledWith(ORG, [], 1, false);
  });

  it("shows an empty state", () => {
    useAuditLog.mockReturnValue({ isError: false, isPending: false, data: { total: 0, items: [] } });
    show();
    expect(screen.getByText("No activity yet")).toBeInTheDocument();
  });
});
