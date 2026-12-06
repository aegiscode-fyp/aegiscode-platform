/** Member search (GitHub-style): results while typing, pick to invite, members not selectable. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as rtlRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) },
}));

const { MemberSearchCard } = await import("@/features/invitations/components/member-search");

const ORG = "a".repeat(24);
const ok = <T,>(data: T) => Promise.resolve({ data, response: new Response() });
const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const people = [
  { id: "1".repeat(24), name: "Sara Ahmed", avatarUrl: null, emailHint: "sa•••@example.com", status: "available" },
  { id: "2".repeat(24), name: "Sara Khan", avatarUrl: null, emailHint: "sk•••@example.com", status: "member" },
];

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("MemberSearchCard", () => {
  it("shows matching accounts with hidden emails and invites the one picked", async () => {
    get.mockImplementation(() => ok(people));
    post.mockImplementation(() => ok({ id: "x", email: "sara@example.com" }));
    const user = userEvent.setup();
    render(<MemberSearchCard orgId={ORG} />);

    const box = screen.getByRole("combobox", { name: /search people/i });
    await user.type(box, "sara");
    expect(await screen.findByText("Sara Ahmed")).toBeInTheDocument();
    expect(screen.getByText("sa•••@example.com")).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith("/api/v1/orgs/{org_id}/member-search", {
      params: { path: { org_id: ORG }, query: { q: "sara" } },
    });

    // Already a member: shown but not selectable.
    const member = screen.getByRole("option", { name: /sara khan/i });
    expect(member).toHaveAttribute("aria-disabled", "true");
    await user.pointer({ keys: "[MouseLeft]", target: member });
    expect(post).not.toHaveBeenCalled();

    await user.keyboard("{Enter}"); // first option is active
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith("/api/v1/orgs/{org_id}/invitations", {
      params: { path: { org_id: ORG } },
      body: { userId: people[0].id, role: "viewer" },
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Invitation sent to Sara Ahmed", expect.anything()));
    expect(box).toHaveValue("");
  });

  it("offers an email invitation for a full address without an account", async () => {
    get.mockImplementation(() => ok([]));
    post.mockImplementation(() => ok({ id: "x", email: "new@example.com" }));
    const user = userEvent.setup();
    render(<MemberSearchCard orgId={ORG} />);
    await user.type(screen.getByRole("combobox", { name: /search people/i }), "New@Example.com");
    const option = await screen.findByRole("option", { name: /invite new@example.com by email/i });
    await user.pointer({ keys: "[MouseLeft]", target: option });
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/v1/orgs/{org_id}/invitations", {
        params: { path: { org_id: ORG } },
        body: { email: "new@example.com", role: "viewer" },
      }),
    );
  });

  it("does not search before two characters", async () => {
    const user = userEvent.setup();
    render(<MemberSearchCard orgId={ORG} />);
    await user.type(screen.getByRole("combobox", { name: /search people/i }), "s");
    await new Promise((r) => setTimeout(r, 350));
    expect(get).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
