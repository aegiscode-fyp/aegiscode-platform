/** Show/hide password: the value is hidden by default and again after submit. */
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { PasswordInput } from "@/components/ui/password-input";

function Form() {
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <label htmlFor="pw">Password</label>
      <PasswordInput id="pw" autoComplete="new-password" />
      <button type="submit">Create account</button>
    </form>
  );
}

describe("PasswordInput", () => {
  it("starts hidden and toggles between hidden and shown", async () => {
    const user = userEvent.setup();
    render(<Form />);
    const input = screen.getByLabelText("Password", { selector: "input" });
    expect(input).toHaveAttribute("type", "password");

    await user.type(input, "Correct-Horse-9");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveValue("Correct-Horse-9");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input).toHaveAttribute("type", "password");
  });

  it("hides the password again when the form is submitted", async () => {
    const user = userEvent.setup();
    render(<Form />);
    const input = screen.getByLabelText("Password", { selector: "input" });
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");

    fireEvent.submit(input.closest("form")!);
    expect(input).toHaveAttribute("type", "password");
  });

  it("does not submit the form when the toggle is clicked", async () => {
    const user = userEvent.setup();
    let submitted = 0;
    render(
      <form onSubmit={(event) => { event.preventDefault(); submitted += 1; }}>
        <PasswordInput aria-label="Password" />
      </form>,
    );
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(submitted).toBe(0);
  });
});
