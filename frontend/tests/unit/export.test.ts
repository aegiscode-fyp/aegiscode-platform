/** Report download (FR-27, plan F8): no file unless the whole, correct response arrived (UC-07 E5). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadReport, EXPORT_FAILED, exportQuery, filenameFrom } from "@/features/reports/export";

const PROJECT = "6751a0c0ffee0000deadbeef";

describe("exportQuery", () => {
  it("sends only the format and standard from Overview / Compliance", () => {
    expect(exportQuery("pdf", { standard: "owasp2021" }).toString()).toBe("format=pdf&standard=owasp2021");
  });

  it("sends the findings filters from the Findings screen", () => {
    const query = exportQuery("json", {
      filters: { severity: ["critical", "high"], status: ["open"], engine: ["SAST"], owasp: ["A05"], owaspEdition: "2025" },
    });
    expect(query.getAll("severity")).toEqual(["critical", "high"]);
    expect(query.getAll("status")).toEqual(["open"]);
    expect(query.getAll("engine")).toEqual(["SAST"]);
    expect(query.get("owaspEdition")).toBe("2025");
  });

  it("turns an empty status choice into every status, as the Findings screen means it", () => {
    const query = exportQuery("json", {
      filters: { severity: [], status: [], engine: [], owasp: [], owaspEdition: "2021" },
    });
    expect(query.getAll("status")).toEqual(["open", "confirmed", "dismissed", "fixed"]);
  });
});

describe("filenameFrom", () => {
  it("uses the API's file name", () => {
    expect(filenameFrom('attachment; filename="aegiscode-shop-20261205.pdf"', "pdf")).toBe(
      "aegiscode-shop-20261205.pdf",
    );
  });

  it.each([
    ['attachment; filename="../../etc/passwd.pdf"'], // path characters
    ['attachment; filename="report.exe"'], // wrong extension
    ['attachment; filename="a b.pdf"'],
    [null],
  ])("falls back to a safe name for %s", (header) => {
    expect(filenameFrom(header, "pdf")).toBe("aegiscode-report.pdf");
  });
});

describe("downloadReport", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let clicks: { href: string; download: string }[];

  beforeEach(() => {
    clicks = [];
    vi.stubGlobal("fetch", fetchMock);
    document.cookie = "aegis_csrf=test-csrf-token; path=/";
    URL.createObjectURL = vi.fn(() => "blob:report");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ href: this.href, download: this.download });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  const respond = (body: BodyInit, init: ResponseInit) => fetchMock.mockResolvedValueOnce(new Response(body, init));

  it("saves the complete PDF under the API's file name and sends the CSRF header", async () => {
    respond("%PDF-1.7 ...", {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="aegiscode-shop-20261205.pdf"',
      },
    });
    await downloadReport(PROJECT, "pdf", { standard: "owasp2025" });

    const request = fetchMock.mock.calls[0][0] as Request;
    expect(new URL(request.url).pathname).toBe(`/api/v1/projects/${PROJECT}/reports/export`);
    expect(new URL(request.url).search).toBe("?format=pdf&standard=owasp2025");
    expect(request.headers.get("X-CSRF-Token")).toBe("test-csrf-token");
    expect(request.credentials).toBe("same-origin");
    expect(clicks).toEqual([{ href: "blob:report", download: "aegiscode-shop-20261205.pdf" }]);
  });

  it.each([
    ["a 500 JSON error", "{\"error\":{\"code\":\"export_failed\"}}", 500, "application/json"],
    ["a 200 with the wrong type (e.g. an HTML error page)", "<html>", 200, "text/html"],
    ["a 200 'PDF' that is not a PDF", "not a pdf", 200, "application/pdf"],
    ["an empty file", "", 200, "application/pdf"],
  ])("saves nothing on %s", async (_, body, status, type) => {
    respond(body, { status, headers: { "Content-Type": type } });
    await expect(downloadReport(PROJECT, "pdf")).rejects.toThrow(EXPORT_FAILED);
    expect(clicks).toEqual([]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("saves nothing when the network fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(downloadReport(PROJECT, "json")).rejects.toThrow();
    expect(clicks).toEqual([]);
  });

  it("refuses a project id that is not an ObjectId (no path tricks)", async () => {
    await expect(downloadReport("../../auth/logout", "pdf")).rejects.toThrow(EXPORT_FAILED);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
