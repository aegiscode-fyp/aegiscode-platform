/** Findings filters live in the URL, which is untrusted: only valid values reach the API. */
import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/orgs/o/projects/p/findings",
  useSearchParams: () => search,
}));

const { useFindingFilters } = await import("@/features/findings/hooks/use-finding-filters");
const { SearchBox } = await import("@/features/findings/components/search-box");
const { exportQuery } = await import("@/features/reports/export");

describe("useFindingFilters", () => {
  beforeEach(() => replace.mockReset());

  it("keeps valid type, CWE, search and scan values", () => {
    search = new URLSearchParams(
      "type=xss&type=sql-injection&cwe=CWE-79&cwe=none&q=src/routes&scan=" + "a".repeat(24),
    );
    const { result } = renderHook(() => useFindingFilters());
    expect(result.current.filters).toMatchObject({
      type: ["xss", "sql-injection"],
      cwe: ["CWE-79", "none"],
      q: "src/routes",
      scan: "a".repeat(24),
    });
  });

  it("drops invalid values from the URL", () => {
    search = new URLSearchParams();
    for (const t of ["XSS", "$ne", "a b", "<script>"]) search.append("type", t);
    for (const c of ["79", "CWE-0", '{"$ne":null}']) search.append("cwe", c);
    search.set("scan", "not-an-id");
    search.set("q", "x".repeat(500));
    const { result } = renderHook(() => useFindingFilters());
    expect(result.current.filters.type).toEqual([]);
    expect(result.current.filters.cwe).toEqual([]);
    expect(result.current.filters.scan).toBeNull();
    expect(result.current.filters.q).toHaveLength(200);
  });

  it("writes the new filters back to the URL and resets the page", () => {
    search = new URLSearchParams("page=3");
    const { result } = renderHook(() => useFindingFilters());
    act(() => result.current.setFilters({ type: ["xss"], cwe: ["none"], q: "users", scan: "b".repeat(24) }));
    const url = new URL(replace.mock.calls[0][0], "http://x");
    expect(url.searchParams.getAll("type")).toEqual(["xss"]);
    expect(url.searchParams.getAll("cwe")).toEqual(["none"]);
    expect(url.searchParams.get("q")).toBe("users");
    expect(url.searchParams.get("scan")).toBe("b".repeat(24));
    expect(url.searchParams.has("page")).toBe(false);
  });
});

describe("SearchBox", () => {
  it("reports the trimmed text after a pause, and at once on Enter or clear", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onChange = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { rerender } = render(<SearchBox value="" onChange={onChange} label="Search path" />);
    const box = screen.getByRole("searchbox", { name: "Search path" });

    await user.type(box, " users ");
    expect(onChange).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("users");

    rerender(<SearchBox value="users" onChange={onChange} label="Search path" />); // the URL now has it
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    act(() => vi.advanceTimersByTime(0));
    expect(onChange).toHaveBeenLastCalledWith("");
    vi.useRealTimers();
  });

  it("limits the text to 200 characters", () => {
    render(<SearchBox value="" onChange={() => {}} label="Search path" />);
    expect(screen.getByRole("searchbox")).toHaveAttribute("maxLength", "200");
  });
});

describe("exportQuery with the new filters", () => {
  it("sends type, CWE, search and scan like the findings list", () => {
    const query = exportQuery("json", {
      filters: {
        severity: [],
        status: ["open"],
        engine: [],
        owasp: [],
        owaspEdition: "2025",
        type: ["xss"],
        cwe: ["CWE-79", "none"],
        q: "  routes ",
        scan: "c".repeat(24),
      },
    });
    expect(query.getAll("type")).toEqual(["xss"]);
    expect(query.getAll("cwe")).toEqual(["CWE-79", "none"]);
    expect(query.get("q")).toBe("routes");
    expect(query.get("scan")).toBe("c".repeat(24));
  });

  it("leaves them out when empty", () => {
    const query = exportQuery("json", {
      filters: { severity: [], status: [], engine: [], owasp: [], owaspEdition: "2025", type: [], cwe: [], q: " ", scan: null },
    });
    expect(["type", "cwe", "q", "scan"].some((k) => query.has(k))).toBe(false);
  });
});
