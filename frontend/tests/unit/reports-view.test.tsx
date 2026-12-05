/** Reports page (UC-07): recent exports, empty state, and names shown as text (no HTML). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useRecentExports = vi.fn();
vi.mock("@/features/reports/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/reports/api")>()),
  useRecentExports: (...args: unknown[]) => useRecentExports(...args),
}));

const { ReportsView } = await import("@/features/reports/components/reports-view");

const PROJECT = "6751a0c0ffee0000deadbeef";
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReportsView projectId={PROJECT} />
    </QueryClientProvider>,
  );

describe("ReportsView", () => {
  beforeEach(() => useRecentExports.mockReset());

  it("explains both formats and offers the export menu", () => {
    useRecentExports.mockReturnValue({ isError: false, isPending: false, data: [] });
    show();
    expect(screen.getByRole("heading", { name: "Reports" })).toBeInTheDocument();
    expect(screen.getByText("PDF report")).toBeInTheDocument();
    expect(screen.getByText("JSON data")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /export/i })).toBeEnabled();
    expect(screen.getByText("No exports yet")).toBeInTheDocument();
  });

  it("lists past exports and renders names as plain text", () => {
    useRecentExports.mockReturnValue({
      isError: false,
      isPending: false,
      data: [
        {
          id: "a".repeat(24),
          format: "pdf",
          generatedAt: new Date().toISOString(),
          generatedBy: { id: "b".repeat(24), name: '<img src=x onerror="alert(1)">' },
          findingCount: 6,
          truncated: false,
        },
        {
          id: "c".repeat(24),
          format: "json",
          generatedAt: new Date().toISOString(),
          generatedBy: null,
          findingCount: 1,
          truncated: true,
        },
      ],
    });
    const { container } = show();
    expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("6 findings")).toBeInTheDocument();
    expect(screen.getByText("Deleted account")).toBeInTheDocument();
    expect(screen.getByText("(first part)")).toBeInTheDocument();
  });

  it("shows an error with a retry when the list cannot be loaded (UC-07 E4)", () => {
    useRecentExports.mockReturnValue({ isError: true, isPending: false, error: new TypeError("x"), refetch: vi.fn() });
    show();
    expect(screen.getByText("Cannot reach the server. Check your connection.")).toBeInTheDocument();
  });
});
