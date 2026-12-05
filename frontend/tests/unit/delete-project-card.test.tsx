/** Deleting a project needs its name typed again; errors are shown, never hidden. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const replace = vi.fn();
const toastError = vi.fn();
let pending = false;

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) } }));
vi.mock("@/features/projects/api", () => ({
  useDeleteProject: () => ({ mutate, isPending: pending }),
}));

const { DeleteProjectCard } = await import("@/features/projects/components/delete-project-card");

const PROJECT = {
  id: "a".repeat(24),
  orgId: "b".repeat(24),
  name: "Vulnerable-Shop",
  description: null,
  createdAt: "2026-12-01T10:00:00Z",
  lastScanAt: null,
  hasApiKey: true,
  myRole: "admin" as const,
};

describe("DeleteProjectCard", () => {
  beforeEach(() => {
    mutate.mockReset();
    replace.mockReset();
    toastError.mockReset();
    pending = false;
  });

  it("only enables delete once the name is typed (any case, spaces trimmed)", async () => {
    const user = userEvent.setup();
    render(<DeleteProjectCard project={PROJECT} />);
    await user.click(screen.getByRole("button", { name: /delete project/i }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = screen.getAllByRole("button", { name: /delete project/i }).at(-1)!;
    expect(dialog).toHaveTextContent("cannot be undone");
    expect(confirm).toBeDisabled();

    await user.type(screen.getByLabelText(/to confirm/), "vulnerable-sho");
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText(/to confirm/), "p  ");
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(mutate).toHaveBeenCalledWith("vulnerable-shop", expect.anything());
  });

  it("goes back to the organization after deleting, and shows errors", async () => {
    const user = userEvent.setup();
    render(<DeleteProjectCard project={PROJECT} />);
    await user.click(screen.getByRole("button", { name: /delete project/i }));
    await user.type(screen.getByLabelText(/to confirm/), "Vulnerable-Shop{Enter}");
    const callbacks = mutate.mock.calls[0][1];
    callbacks.onSuccess();
    expect(replace).toHaveBeenCalledWith(`/orgs/${PROJECT.orgId}`);
    callbacks.onError(new Error("boom"));
    expect(toastError).toHaveBeenCalledWith("Something went wrong.");
  });
});
