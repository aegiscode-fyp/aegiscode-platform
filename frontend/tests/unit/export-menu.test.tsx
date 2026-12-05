/** ExportMenu (plan F8): one export at a time, a progress state, an error toast and no file on failure. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as rtlRender, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const downloadReport = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };

vi.mock("@/features/reports/export", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/reports/export")>()),
  downloadReport: (...args: unknown[]) => downloadReport(...args),
}));
vi.mock("sonner", () => ({ toast }));

const { ExportMenu } = await import("@/features/reports/components/export-menu");

const PROJECT = "6751a0c0ffee0000deadbeef";

const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

async function choose(user: ReturnType<typeof userEvent.setup>, item: RegExp) {
  await user.click(screen.getByRole("button", { name: /export/i }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

describe("ExportMenu", () => {
  beforeEach(() => {
    downloadReport.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
  });

  it("shows Generating… and blocks a second export until the first one finishes", async () => {
    let finish!: () => void;
    downloadReport.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<ExportMenu projectId={PROJECT} options={{ standard: "owasp2021" }} />);

    await choose(user, /pdf report/i);
    const button = screen.getByRole("button", { name: /generating/i });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    await user.click(button); // ignored: no menu, no second export
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(downloadReport).toHaveBeenCalledTimes(1);
    expect(downloadReport).toHaveBeenCalledWith(PROJECT, "pdf", { standard: "owasp2021" });

    finish();
    await waitFor(() => expect(screen.getByRole("button", { name: /export/i })).toBeEnabled());
    expect(toast.success).toHaveBeenCalledWith("PDF report downloaded");
  });

  it("shows the E5 error toast when the export fails", async () => {
    downloadReport.mockRejectedValueOnce(new Error("boom"));
    const user = userEvent.setup();
    render(<ExportMenu projectId={PROJECT} />);

    await choose(user, /json data/i);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("The report could not be generated. Try again."),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /export/i })).toBeEnabled();
  });
});
