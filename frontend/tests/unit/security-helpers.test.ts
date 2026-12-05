/** Small helpers that guard against open redirects, prototype tricks and leaking hashed paths. */
import { describe, expect, it } from "vitest";

import { safeNextPath } from "@/features/auth/api";
import { oauthErrorMessage } from "@/features/auth/schemas";
import { formatLocation } from "@/features/findings/owasp";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { isObjectId } from "@/lib/format";

describe("safeNextPath (no open redirect after sign-in)", () => {
  it.each(["/orgs", "/orgs/abc/projects/def/findings?severity=high", "/account"])("keeps %s", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    ["java", "script:alert(1)"].join(""), // a script URL
    "/orgs\"><script>",
    "",
    null,
    undefined,
    `/${"a".repeat(300)}`,
  ])("replaces %s with /orgs", (value) => {
    expect(safeNextPath(value)).toBe("/orgs");
  });
});

describe("oauthErrorMessage (?error=… from the URL is untrusted)", () => {
  it("knows the sign-in errors", () => {
    expect(oauthErrorMessage("github_cancelled")).toMatch(/GitHub/);
    expect(oauthErrorMessage("google_failed")).toMatch(/Google/);
  });

  it.each(["constructor", "__proto__", "toString", "<img src=x>", null])("ignores %s", (code) => {
    expect(oauthErrorMessage(code)).toBeUndefined();
  });
});

describe("ApiError", () => {
  it("shows the server's safe message and field errors", () => {
    const error = ApiError.from(422, {
      error: { code: "validation_error", message: "Check the form.", details: [{ loc: ["body", "name"], msg: "Too long" }] },
    });
    expect(error.message).toBe("Check the form.");
    expect(error.fieldErrors).toEqual({ name: "Too long" });
  });

  it("never shows raw bodies for 5xx / 429 without a message", () => {
    expect(ApiError.from(502, "<html>Bad gateway</html>").message).toBe("The server had a problem. Please try again.");
    expect(ApiError.from(429, null).message).toMatch(/Too many attempts/);
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe("Cannot reach the server. Check your connection.");
  });
});

describe("formatLocation (zero-upload strict mode)", () => {
  it("shows file:line and endpoint · param", () => {
    expect(formatLocation({ file: "src/a.js", line: 4, endpoint: "/users", param: "id" })).toBe(
      "src/a.js:4  ·  /users · id",
    );
  });

  it("never shows a hashed path as if it were a path", () => {
    const hashed = `sha256:${"a".repeat(64)}`;
    expect(formatLocation({ file: hashed, line: 3, endpoint: null, param: null })).toBe("hidden path:3");
  });

  it("is null when no location was sent", () => {
    expect(formatLocation(null)).toBeNull();
  });
});

describe("isObjectId", () => {
  it.each([["6751a0c0ffee0000deadbeef", true], ["6751A0C0FFEE0000DEADBEEF", false], ["{$ne:1}", false]])(
    "%s → %s",
    (value, expected) => expect(isObjectId(value)).toBe(expected),
  );
});
