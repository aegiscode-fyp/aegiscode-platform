import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LogoHero } from "@/features/marketing/logo-hero";

describe("LogoHero (3D sign-in logo)", () => {
  it("is decorative and survives pointer interaction", () => {
    const { container } = render(
      <aside>
        <LogoHero />
      </aside>,
    );
    const stage = container.querySelector(".logo3d") as HTMLElement;
    expect(stage).toHaveAttribute("aria-hidden", "true");
    expect(() => {
      fireEvent.pointerDown(stage, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
      fireEvent.pointerUp(stage, { pointerId: 1, clientX: 10, clientY: 10 });
    }).not.toThrow();
  });
});
