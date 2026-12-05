/** Redesigned shell and overview: ⌘K menu, metric panel, severity bar, project risk list, keyboard table. */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const setTheme = vi.fn();
let params: Record<string, string> = {};
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useParams: () => params,
  usePathname: () => "/",
}));
// cmdk measures its list; jsdom has no ResizeObserver or scrollIntoView.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};

vi.mock("next-themes", () => ({ useTheme: () => ({ setTheme, resolvedTheme: "light" }) }));

const ORG = "a".repeat(24);
const PROJECT = "b".repeat(24);
const OTHER = "c".repeat(24);
const project = (id: string, name: string, extra: object = {}) => ({
  id,
  orgId: ORG,
  name,
  description: null,
  createdAt: "2026-12-01T00:00:00Z",
  lastScanAt: "2026-12-05T00:00:00Z",
  hasApiKey: true,
  myRole: "admin",
  ...extra,
});
let projects = [project(PROJECT, "shop"), project(OTHER, "portal")];
vi.mock("@/features/orgs/api", () => ({
  useOrganizations: () => ({ data: [{ id: ORG, name: "Lab", myRole: "admin" }] }),
  useOrganization: () => ({ isPending: false, isError: false, data: { id: ORG, name: "Lab", myRole: "admin" } }),
}));
vi.mock("@/features/projects/api", () => ({
  useProjects: () => ({ isPending: false, isError: false, data: projects }),
  useProject: (id?: string) => ({ data: id ? projects.find((p) => p.id === id) : undefined }),
  useCreateProject: () => ({ mutate: vi.fn(), isPending: false }),
}));

const { CommandMenu } = await import("@/components/layout/command-menu");
const { Metric, MetricGroup, SeverityBar } = await import("@/features/projects/components/kpi-card");
const { ProjectsView } = await import("@/features/projects/components/projects-view");
const { FindingsTable } = await import("@/features/findings/components/findings-table");

beforeEach(() => {
  push.mockReset();
  setTheme.mockReset();
  params = {};
  projects = [project(PROJECT, "shop"), project(OTHER, "portal")];
});

describe("command menu", () => {
  it("opens with Ctrl+K and jumps to a project page", () => {
    params = { orgId: ORG, projectId: PROJECT };
    render(<CommandMenu />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByText("Compliance"));
    expect(push).toHaveBeenCalledWith(`/orgs/${ORG}/projects/${PROJECT}/compliance`);
  });

  it("lists other projects and organizations, and switches the theme", () => {
    params = { orgId: ORG, projectId: PROJECT };
    render(<CommandMenu />);
    fireEvent.click(screen.getByRole("button", { name: /search and jump/i }));
    const dialog = screen.getByRole("dialog");
    // The current project is not offered as a jump target; the other one is.
    fireEvent.click(within(dialog).getByText("portal"));
    expect(push).toHaveBeenCalledWith(`/orgs/${ORG}/projects/${OTHER}`);
    fireEvent.click(screen.getByRole("button", { name: /search and jump/i }));
    fireEvent.click(within(screen.getByRole("dialog")).getByText("Dark theme"));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });

  it("offers only general pages outside an organization", () => {
    render(<CommandMenu />);
    fireEvent.keyDown(window, { key: "K", metaKey: true });
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText("Findings")).toBeNull();
    expect(within(dialog).getByText("Lab")).toBeTruthy();
    expect(within(dialog).getByText("Account")).toBeTruthy();
  });
});

describe("overview figures", () => {
  it("shows real numbers at once (no counting animation) and links each figure", () => {
    render(
      <MetricGroup>
        <Metric label="Critical and high" value={13} tone="critical" href="/f?severity=critical" />
        <Metric label="Fixed" value={0} tone="success" href="/f?status=fixed" />
      </MetricGroup>,
    );
    const critical = screen.getByRole("link", { name: /critical and high/i });
    expect(critical.getAttribute("href")).toBe("/f?severity=critical");
    expect(within(critical).getByText("13").className).toContain("text-sev-critical");
    // Zero is not coloured: colour only where it needs attention.
    expect(within(screen.getByRole("link", { name: /fixed/i })).getByText("0").className).not.toContain("text-success");
  });

  it("draws the severity bar with an accessible summary and filter links", () => {
    render(<SeverityBar counts={{ critical: 2, high: 3, medium: 0, low: 1, info: 0 }} findingsHref="/f" />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("2 critical, 3 high, 0 medium, 1 low, 0 info");
    expect(screen.getByRole("link", { name: /high/i }).getAttribute("href")).toBe("/f?severity=high");
  });

  it("says so when nothing is open", () => {
    render(<SeverityBar counts={{}} findingsHref="/f" />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("No open findings");
  });
});

describe("project list", () => {
  it("shows each project's open findings by severity", () => {
    projects = [
      project(PROJECT, "shop", { openBySeverity: { critical: 2, high: 0, medium: 5, low: 0, info: 0 } }),
      project(OTHER, "portal", { openBySeverity: { critical: 0, high: 0, medium: 0, low: 0, info: 0 } }),
      project("d".repeat(24), "new-app", { lastScanAt: null, hasApiKey: false }),
    ];
    render(<ProjectsView orgId={ORG} />);
    const rows = screen.getAllByRole("row");
    const shop = rows.find((r) => within(r).queryByText("shop"))!;
    expect(within(shop).getByText("critical")).toBeTruthy();
    expect(within(shop).getByText("medium")).toBeTruthy();
    expect(within(shop).queryByText("high")).toBeNull();
    expect(within(rows.find((r) => within(r).queryByText("portal"))!).getByText("None open")).toBeTruthy();
    expect(within(rows.find((r) => within(r).queryByText("new-app"))!).getByText("Not scanned yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "shop" }).getAttribute("href")).toBe(`/orgs/${ORG}/projects/${PROJECT}`);
  });
});

describe("findings table keyboard", () => {
  it("moves between findings with the arrow keys and j/k", () => {
    const finding = (id: string, type: string) =>
      ({
        id,
        vulnerabilityType: type,
        severity: "high",
        status: "open",
        cwe: "CWE-79",
        fingerprint: id.repeat(4),
        location: { file: "a.js", line: 1 },
        reportingEngines: ["SAST"],
        lastSeenAt: "2026-12-05T00:00:00Z",
        owaspCategory: null,
        owaspCategory2025: null,
      }) as never;
    const onSelect = vi.fn();
    render(<FindingsTable items={[finding("1", "xss"), finding("2", "ssrf")]} owaspEdition="2025" onSelect={onSelect} />);
    const [first, second] = screen.getAllByRole("button");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: "k" });
    expect(document.activeElement).toBe(first);
    fireEvent.click(second);
    expect(onSelect).toHaveBeenCalledWith("2");
  });
});
