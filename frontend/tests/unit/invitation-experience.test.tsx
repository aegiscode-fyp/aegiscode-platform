/** GitHub-style invitations: the invitation page (accept/decline) and in-app pending invites. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as rtlRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
const get = vi.fn();
const replace = vi.fn();
const push = vi.fn();
let signedIn: boolean | null = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/session-hint", () => ({ useSignedInHint: () => signedIn }));
vi.mock("@/lib/link-token", () => ({
  useLinkToken: () => "t".repeat(43),
  rememberLinkToken: vi.fn(),
  forgetRememberedLinkToken: vi.fn(),
  stripLinkToken: vi.fn(),
}));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) },
}));

const { InviteView } = await import("@/features/invitations/components/invite-view");
const { MyInvitations } = await import("@/features/invitations/components/my-invitations");

const ok = <T,>(data: T) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const PREVIEW = {
  orgName: "Demo Lab",
  orgMemberCount: 4,
  orgProjectCount: 2,
  inviterName: "Ayesha Khan",
  inviterAvatarUrl: null,
  role: "viewer",
  email: "sara@example.com",
  invitedAt: "2026-12-06T10:00:00Z",
  expiresAt: "2026-12-13T10:00:00Z",
};
const ME = { id: "u".repeat(24), email: "sara@example.com", name: "Sara", emailVerified: true };

beforeEach(() => {
  post.mockReset();
  get.mockReset();
  replace.mockReset();
  push.mockReset();
  signedIn = true;
  get.mockImplementation((path: string) =>
    path.endsWith("/auth/me") ? ok({ user: ME }) : ok({ password: true, google: true, github: true, email: true }),
  );
});

describe("Invitation page", () => {
  it("shows who invited you to what, and accepting joins the organization", async () => {
    post.mockImplementation((path: string) =>
      path.endsWith("/lookup") ? ok(PREVIEW) : ok({ orgId: "o".repeat(24), orgName: "Demo Lab", role: "viewer", alreadyMember: false }),
    );
    const user = userEvent.setup();
    render(<InviteView />);
    expect(await screen.findByRole("heading", { name: /ayesha khan invited you to join demo lab/i })).toBeInTheDocument();
    expect(screen.getByText("4 members · 2 projects")).toBeInTheDocument();
    expect(screen.getByText(/you can see its projects, findings and reports/i)).toBeInTheDocument();
    expect(screen.getByText(/admins of demo lab will see/i)).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Accept invitation" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/orgs/${"o".repeat(24)}`));
  });

  it("can be declined, even without an account", async () => {
    signedIn = false;
    post.mockImplementation((path: string) => (path.endsWith("/lookup") ? ok(PREVIEW) : ok(undefined)));
    const user = userEvent.setup();
    render(<InviteView />);
    await user.click(await screen.findByRole("button", { name: /decline this invitation/i }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/v1/invitations/decline", { body: { token: "t".repeat(43) } }),
    );
    expect(await screen.findByRole("heading", { name: "Invitation declined" })).toBeInTheDocument();
  });

  it("warns when signed in with another address", async () => {
    get.mockImplementation((path: string) =>
      path.endsWith("/auth/me") ? ok({ user: { ...ME, email: "other@example.com" } }) : ok({}),
    );
    post.mockImplementation(() => ok(PREVIEW));
    render(<InviteView />);
    expect(await screen.findByText(/but you are signed in as/i)).toHaveTextContent("other@example.com");
    expect(screen.getByRole("button", { name: /sign out and switch account/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept invitation" })).toBeNull();
  });
});

describe("Pending invitations in the app", () => {
  it("lists them with accept and decline", async () => {
    const id = "i".repeat(24);
    get.mockImplementation(() =>
      ok([{ id, orgName: "Demo Lab", inviterName: "Ayesha Khan", inviterAvatarUrl: null, role: "viewer", invitedAt: PREVIEW.invitedAt, expiresAt: PREVIEW.expiresAt }]),
    );
    post.mockImplementation(() => ok({ orgId: "o".repeat(24), orgName: "Demo Lab", role: "viewer", alreadyMember: false }));
    const user = userEvent.setup();
    render(<MyInvitations />);
    expect(await screen.findByText("Pending invitations (1)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Accept invitation to Demo Lab" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/v1/invitations/{invitation_id}/accept", {
        params: { path: { invitation_id: id } },
      }),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/orgs/${"o".repeat(24)}`));
  });
});
