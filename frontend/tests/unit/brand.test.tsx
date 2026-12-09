/** Brand: one mark everywhere, illustrations decorative unless labelled. */
import { render, screen } from "@testing-library/react";
import { FolderGit2Icon } from "lucide-react";
import { describe, expect, it } from "vitest";

import * as Illustrations from "@/components/brand/illustrations";
import { RepoIllustration, SearchIllustration } from "@/components/brand/illustrations";
import { LogoMark } from "@/components/brand/logo";
import { MARK } from "@/components/brand/mark";
import { EmptyState } from "@/components/layout/page";

describe("brand", () => {
  it("draws the shared mark shapes and gives each copy its own gradient id", () => {
    const { container } = render(
      <>
        <LogoMark />
        <LogoMark />
      </>,
    );
    const ids = [...container.querySelectorAll("linearGradient")].map((g) => g.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(id).toMatch(/^[a-zA-Z0-9_-]+$/);
    const paths = [...container.querySelectorAll("path")].map((p) => p.getAttribute("d"));
    expect(paths).toContain(MARK.shield);
    expect(paths).toContain(MARK.brackets);
  });

  it("hides the mark from screen readers unless it is given a title", () => {
    render(<LogoMark title="AegisCode" />);
    expect(screen.getByRole("img", { name: "AegisCode" })).toBeInTheDocument();
  });

  it("keeps illustrations decorative by default and labelled when asked", () => {
    const { container } = render(<RepoIllustration />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    render(<SearchIllustration code="404" label="Page not found" />);
    expect(screen.getByRole("img", { name: "Page not found" })).toHaveTextContent("404");
  });

  it("renders every illustration as decoration in the shared 200x140 frame", () => {
    const all = Object.entries(Illustrations);
    expect(all.length).toBeGreaterThanOrEqual(14);
    for (const [name, Art] of all) {
      const { container, unmount } = render(<Art />);
      const svg = container.querySelector("svg");
      expect(svg, name).toHaveAttribute("viewBox", "0 0 200 140");
      expect(svg, name).toHaveAttribute("aria-hidden", "true");
      unmount();
    }
  });

  it("shows the illustration in place of the icon in empty states", () => {
    const { container } = render(
      <EmptyState icon={FolderGit2Icon} illustration={<RepoIllustration />} title="No projects yet" />,
    );
    expect(screen.getByText("No projects yet")).toBeInTheDocument();
    expect(container.querySelector(".lucide-folder-git-2")).toBeNull();
    expect(container.querySelector('svg[viewBox="0 0 200 140"]')).not.toBeNull();
  });
});
