/** Sign-up with a code: the form opens the code dialog; the code creates the account. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as rtlRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
const get = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) },
}));

const { SignupForm } = await import("@/features/auth/components/signup-form");
const { ApiError } = await import("@/lib/api/errors");

const ok = <T,>(data: T) => Promise.resolve({ data, response: new Response() });
const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const USER = { id: "u".repeat(24), email: "sara@example.com", name: "Sara Ahmed", emailVerified: true };

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Full name"), "Sara Ahmed");
  await user.type(screen.getByLabelText("Work email"), "sara@example.com");
  await user.type(screen.getByLabelText("Password"), "a-long-unique-passphrase-42");
  await user.click(screen.getByRole("button", { name: "Create account" }));
}

beforeEach(() => {
  post.mockReset();
  replace.mockReset();
  get.mockImplementation(() => ok({ password: true, google: false, github: false, email: true }));
});

describe("Sign-up with an email code", () => {
  it("opens the code dialog, and a pasted code creates the account", async () => {
    post.mockImplementation((path: string) =>
      path.endsWith("/signup")
        ? ok({ status: "code_sent", email: "sara@example.com", expiresInSeconds: 600, resendAfterSeconds: 60, user: null })
        : ok({ user: USER }),
    );
    const user = userEvent.setup();
    render(<SignupForm />);
    await fillAndSubmit(user);

    const dialog = await screen.findByRole("dialog", { name: /check your email/i });
    expect(dialog).toHaveTextContent("sara@example.com");
    expect(dialog).toHaveTextContent(/send a new code in \d+s/);
    expect(replace).not.toHaveBeenCalled(); // no account, no navigation yet

    await user.click(screen.getByLabelText("Digit 1 of 6"));
    await user.paste("482 913");
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/v1/auth/signup/verify", {
        body: { email: "sara@example.com", code: "482913" },
      }),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/orgs"));
  });

  it("shows a wrong code's message and clears the boxes", async () => {
    post.mockImplementation((path: string) =>
      path.endsWith("/signup")
        ? ok({ status: "code_sent", email: "sara@example.com", expiresInSeconds: 600, resendAfterSeconds: 60, user: null })
        : Promise.reject(new ApiError(422, "invalid_code", "That code is not right. 4 tries left.")),
    );
    const user = userEvent.setup();
    render(<SignupForm />);
    await fillAndSubmit(user);
    await screen.findByRole("dialog");
    await user.click(screen.getByLabelText("Digit 1 of 6"));
    await user.keyboard("123456");
    expect(await screen.findByRole("alert")).toHaveTextContent("4 tries left");
    expect(screen.getByLabelText("Digit 1 of 6")).toHaveValue("");
    expect(replace).not.toHaveBeenCalled();
  });

  it("goes straight in when the server has no email (signed_in)", async () => {
    post.mockImplementation(() => ok({ status: "signed_in", email: "sara@example.com", user: USER }));
    const user = userEvent.setup();
    render(<SignupForm />);
    await fillAndSubmit(user);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/orgs"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
