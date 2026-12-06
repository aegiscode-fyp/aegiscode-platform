/** Deleting your account: shows what happens, blocks the only admin, needs email (+ password). */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
let plan: unknown;
vi.mock("@/features/auth/api", () => ({
  useAccountDeletionPlan: () => ({ data: plan, isPending: false, isError: false }),
  useDeleteAccount: () => ({ mutate, isPending: false, isError: false }),
}));

const { DeleteAccountCard } = await import("@/features/auth/components/delete-account-card");

const USER = {
  id: "u".repeat(24),
  email: "sara@example.com",
  name: "Sara",
  avatarUrl: null,
  emailVerified: true,
  hasPassword: true,
  googleLinked: false,
  githubLinked: false,
  createdAt: "2026-12-01T10:00:00Z",
} as never;

const org = (name: string) => ({ id: name.padEnd(24, "0"), name });

describe("DeleteAccountCard", () => {
  beforeEach(() => mutate.mockReset());

  it("lists what is deleted and left, and needs the email and password", async () => {
    plan = { blockedBy: [], deletes: [org("Solo")], leaves: [org("Team")], needsPassword: true };
    const user = userEvent.setup();
    render(<DeleteAccountCard user={USER} />);
    await user.click(screen.getByRole("button", { name: /delete your account/i }));
    expect(screen.getByText(/deleted with everything/i).parentElement).toHaveTextContent("Solo");
    expect(screen.getByText("You leave:").parentElement).toHaveTextContent("Team");
    const confirm = screen.getByRole("button", { name: /delete my account/i });
    await user.type(screen.getByLabelText(/to confirm/), "SARA@example.com");
    expect(confirm).toBeDisabled(); // password still missing
    await user.type(screen.getByLabelText(/your password/i), "secret-pass");
    await user.click(confirm);
    expect(mutate).toHaveBeenCalledWith({ confirmEmail: "SARA@example.com", password: "secret-pass" });
  });

  it("the only admin of a team is told to hand over first and cannot confirm", async () => {
    plan = { blockedBy: [org("Team")], deletes: [], leaves: [], needsPassword: false };
    const user = userEvent.setup();
    render(<DeleteAccountCard user={USER} />);
    await user.click(screen.getByRole("button", { name: /delete your account/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/only admin/i);
    expect(screen.getByRole("link", { name: "Team" })).toHaveAttribute("href", `/orgs/${org("Team").id}/members`);
    expect(screen.queryByLabelText(/to confirm/)).toBeNull();
    expect(screen.getByRole("button", { name: /delete my account/i })).toBeDisabled();
  });
});
