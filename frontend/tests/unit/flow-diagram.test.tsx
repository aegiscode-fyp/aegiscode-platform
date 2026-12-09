import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FlowDiagram } from "@/features/marketing/flow-diagram";

describe("FlowDiagram (3D landing model)", () => {
  it("starts on AegisCode and highlights the block you pick", () => {
    render(<FlowDiagram />);
    expect(screen.getByRole("button", { name: "AegisCode" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));
    expect(screen.getByRole("button", { name: "Dashboard" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "AegisCode" })).toHaveAttribute("aria-pressed", "false");
  });

  it("explains each block on hover and keeps the zero-upload promise in the caption", () => {
    render(<FlowDiagram />);
    expect(screen.getByRole("button", { name: "Dashboard" })).toHaveAttribute(
      "title",
      expect.stringMatching(/only each finding's type, severity, file and line/),
    );
    expect(screen.getByText("Stays local:")).toBeInTheDocument();
    expect(screen.getByText("Sent, after you approve:")).toBeInTheDocument();
  });

  it("can be turned with the keyboard", () => {
    render(<FlowDiagram />);
    const stage = screen.getByRole("group", { name: /data flow model/i });
    expect(stage).toHaveAttribute("tabindex", "0");
    expect(() => fireEvent.keyDown(stage, { key: "ArrowLeft" })).not.toThrow();
  });
});
