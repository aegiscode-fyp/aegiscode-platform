/** Bulk status change (plan F5) and sign-out reaching every open tab (plan F2). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as rtlRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const patch = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  api: { PATCH: (...args: unknown[]) => patch(...args) },
}));

const { BulkStatusBar } = await import("@/features/findings/components/bulk-status-bar");
const { FindingsTable } = await import("@/features/findings/components/findings-table");
const { announceSignedOut, onSignedOutElsewhere } = await import("@/lib/auth-channel");

const PROJECT = "6751a0c0ffee0000deadbeef";
const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const finding = (id: string, type: string) =>
  ({
    id,
    vulnerabilityType: type,
    severity: "high",
    status: "open",
    cwe: "CWE-79",
    fingerprint: id.repeat(8),
    location: { file: "a.js", line: 1 },
    reportingEngines: ["SAST"],
    lastSeenAt: "2026-12-05T00:00:00Z",
    owaspCategory: null,
    owaspCategory2025: null,
  }) as never;

beforeEach(() => {
  patch.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("bulk selection", () => {
  it("ticks rows without opening them, and selects the whole page from the header", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onCheckedChange = vi.fn();
    const items = [finding("1", "xss"), finding("2", "ssrf")];
    const { rerender } = render(
      <FindingsTable
        items={items}
        owaspEdition="2025"
        onSelect={onSelect}
        checked={new Set()}
        onCheckedChange={onCheckedChange}
      />,
    );
    await user.click(screen.getByRole("checkbox", { name: /select xss/i }));
    expect(onCheckedChange).toHaveBeenLastCalledWith(new Set(["1"]));
    expect(onSelect).not.toHaveBeenCalled(); // ticking is not opening

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <FindingsTable
          items={items}
          owaspEdition="2025"
          onSelect={onSelect}
          checked={new Set(["1"])}
          onCheckedChange={onCheckedChange}
        />
      </QueryClientProvider>,
    );
    const all = screen.getByRole("checkbox", { name: /select all/i });
    expect(all).toHaveAttribute("data-state", "indeterminate");
    await user.click(all);
    expect(onCheckedChange).toHaveBeenLastCalledWith(new Set(["1", "2"]));
  });

  it("has no checkboxes for viewers (no selection props)", () => {
    render(<FindingsTable items={[finding("1", "xss")]} owaspEdition="2025" onSelect={vi.fn()} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("sends one request for all ticked findings and reports the result", async () => {
    patch.mockResolvedValueOnce({ data: { updated: 2, unchanged: 1 }, response: new Response() });
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(<BulkStatusBar projectId={PROJECT} ids={["1", "2", "3"]} onDone={onDone} />);
    expect(screen.getByText("3 selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /change status/i }));
    await user.click(await screen.findByRole("menuitem", { name: "Dismissed" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(patch).toHaveBeenCalledWith("/api/v1/projects/{project_id}/findings/status", {
      params: { path: { project_id: PROJECT } },
      body: { ids: ["1", "2", "3"], status: "dismissed", note: null },
    });
    expect(toast.success).toHaveBeenCalledWith("2 findings marked as dismissed (1 already were)");
  });
});

describe("sign-out across tabs", () => {
  it("tells other tabs, and ignores unrelated messages", async () => {
    const handler = vi.fn();
    const stop = onSignedOutElsewhere(handler);
    const stranger = new BroadcastChannel("aegiscode-auth");
    stranger.postMessage("signed-out"); // wrong shape
    stranger.postMessage({ type: "something-else" });
    announceSignedOut();
    await waitFor(() => expect(handler).toHaveBeenCalledTimes(1));
    stranger.close();
    stop();
  });
});
