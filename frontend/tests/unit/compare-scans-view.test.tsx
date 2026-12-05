/** Compare scans (FR-22, UC-07 step 6): counts per tab, honest "Not reported", empty states. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useScans = vi.fn();
const useScanComparison = vi.fn();
const replace = vi.fn();
let search = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/orgs/o/projects/p/scans/compare",
  useSearchParams: () => search,
}));
vi.mock("@/features/projects/api", () => ({
  useProject: () => ({ data: { myRole: "viewer" } }),
}));
vi.mock("@/features/findings/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/findings/api")>()),
  useScans: (...args: unknown[]) => useScans(...args),
  useScanComparison: (...args: unknown[]) => useScanComparison(...args),
  useFinding: () => ({ data: undefined, isPending: false, isError: false }),
}));

const { CompareScansView } = await import("@/features/findings/components/compare-scans-view");

const ORG = "6751a0c0ffee0000deadbee0";
const PROJECT = "6751a0c0ffee0000deadbeef";
const A = "a".repeat(24);
const B = "b".repeat(24);

function scan(id: string, scope: "full" | "partial" = "full") {
  return {
    id,
    receivedAt: "2026-12-01T10:00:00Z",
    source: "ci",
    scope,
    commit: null,
    durationsMs: {},
    engines: ["SAST"],
    incompleteEngines: [],
    scannerVersion: "0.1.0",
    scanStartedAt: "2026-12-01T09:59:00Z",
    scanFinishedAt: "2026-12-01T10:00:00Z",
    totalFindings: 1,
    severityCounts: { high: 1 },
    newFindings: 0,
    fixedFindings: 0,
    reopenedFindings: 0,
  };
}

function finding(name: string, file: string) {
  return {
    id: name.padEnd(24, "0").slice(0, 24).replace(/[^a-f0-9]/g, "0"),
    fingerprint: "f".repeat(64),
    vulnerabilityType: name,
    severity: "high",
    cwe: "CWE-89",
    owaspCategory: "A03",
    owaspLabel: "A03 Injection",
    owaspCategory2025: "A05",
    owaspLabel2025: "A05 Injection",
    location: { file, line: 4, endpoint: null, param: null },
    ruleIds: [],
    reportingEngines: ["SAST"],
    confidenceScore: 0.9,
    status: "open",
    firstSeenAt: "2026-12-01T10:00:00Z",
    lastSeenAt: "2026-12-01T10:00:00Z",
  };
}

function comparison(certain: boolean, newer = scan(B)) {
  return {
    older: scan(A),
    newer,
    new: [finding("sql-injection", '<img src=x onerror="alert(1)">.js')],
    fixed: [finding("xss", "src/a.js"), finding("open-redirect", "src/b.js")],
    newTotal: 1,
    fixedTotal: 2,
    unchangedTotal: 7,
    fixedIsCertain: certain,
    listLimit: 500,
  };
}

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CompareScansView orgId={ORG} projectId={PROJECT} />
    </QueryClientProvider>,
  );

describe("CompareScansView", () => {
  beforeEach(() => {
    search = new URLSearchParams();
    replace.mockReset();
    useScans.mockReturnValue({ isError: false, isPending: false, data: { items: [scan(B), scan(A)], total: 2 } });
  });

  it("compares the latest scan with the one before by default", () => {
    useScanComparison.mockReturnValue({ isError: false, isPending: false, data: comparison(true) });
    show();
    expect(useScanComparison).toHaveBeenLastCalledWith(PROJECT, A, B);
    expect(screen.getByRole("tab", { name: "New (1)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Fixed (2)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Unchanged (7)" })).toBeInTheDocument();
    expect(screen.queryByText(/does not mean fixed/)).toBeNull();
  });

  it("renders locations as text, never as HTML", () => {
    useScanComparison.mockReturnValue({ isError: false, isPending: false, data: comparison(true) });
    const { container } = show();
    expect(screen.getByText(/<img src=x onerror/)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });

  it('says "Not reported" instead of "Fixed" when the later scan cannot prove a fix', async () => {
    useScanComparison.mockReturnValue({
      isError: false,
      isPending: false,
      data: comparison(false, scan(B, "partial")),
    });
    show();
    expect(screen.getByRole("tab", { name: "Not reported (2)" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^Fixed/ })).toBeNull();
    expect(screen.getByText(/does not mean fixed/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Not reported (2)" }));
    expect(screen.getByText("Open redirect")).toBeInTheDocument();
  });

  it("uses scans from the URL and ignores invalid ids", () => {
    search = new URLSearchParams({ from: B, to: A });
    useScanComparison.mockReturnValue({ isError: false, isPending: true, data: undefined });
    show();
    expect(useScanComparison).toHaveBeenLastCalledWith(PROJECT, B, A);

    search = new URLSearchParams({ from: '{"$ne":1}', to: "../x" });
    show();
    expect(useScanComparison).toHaveBeenLastCalledWith(PROJECT, A, B);
  });

  it("asks for two different scans", () => {
    search = new URLSearchParams({ from: A, to: A });
    useScanComparison.mockReturnValue({ isError: false, isPending: true, data: undefined });
    show();
    expect(screen.getByText("Pick two different scans")).toBeInTheDocument();
  });

  it("explains when there are not enough scans", () => {
    useScans.mockReturnValue({ isError: false, isPending: false, data: { items: [scan(A)], total: 1 } });
    useScanComparison.mockReturnValue({ isError: false, isPending: true, data: undefined });
    show();
    expect(screen.getByText("Not enough scans yet")).toBeInTheDocument();
  });

  it("shows API errors with a retry", () => {
    useScanComparison.mockReturnValue({
      isError: true,
      isPending: false,
      error: new Error("Scan not found."),
      refetch: vi.fn(),
    });
    show();
    expect(screen.getByRole("button", { name: /try again|retry/i })).toBeInTheDocument();
  });
});
