/** Deleting an organization: name typed again, then back to the organization list. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const replace = vi.fn();
const toastError = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) } }));
vi.mock("@/features/orgs/api", () => ({
  useDeleteOrganization: () => ({ mutate, isPending: false }),
}));

const { DeleteOrganizationCard } = await import("@/features/orgs/components/delete-organization-card");

const ORG = {
  id: "a".repeat(24),
  name: "Demo  Lab",
  createdAt: "2026-12-01T10:00:00Z",
  myRole: "admin" as const,
  memberCount: 3,
  projectCount: 1,
  isOwner: true,
  canDelete: true,
};

describe("DeleteOrganizationCard", () => {
  beforeEach(() => {
    mutate.mockReset();
    replace.mockReset();
    toastError.mockReset();
  });

  it("says what is lost and only enables delete once the name is typed", async () => {
    const user = userEvent.setup();
    render(<DeleteOrganizationCard org={ORG} />);
    expect(screen.getByText(/1 project,/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /delete organization/i }));
    const confirm = screen.getByRole("button", { name: /delete this organization/i });
    expect(screen.getByRole("alertdialog")).toHaveTextContent("removes 3 members");
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText(/to confirm/), "demo lab ");
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(mutate).toHaveBeenCalledWith("demo lab", expect.anything());

    mutate.mock.calls[0][1].onSuccess();
    expect(replace).toHaveBeenCalledWith("/orgs");
    mutate.mock.calls[0][1].onError(new Error("Only the person who created this organization can delete it."));
    expect(toastError).toHaveBeenCalled();
  });
});
