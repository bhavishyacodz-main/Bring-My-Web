import { describe, expect, it } from "vitest";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

const origin = "https://app.example.com";

describe("getSafeNextPath", () => {
  it("accepts a same-origin relative path and preserves query and hash", () => {
    expect(getSafeNextPath("/dashboard/settings?tab=profile#email", origin))
      .toBe("/dashboard/settings?tab=profile#email");
  });

  it("rejects an absolute external destination", () => {
    expect(getSafeNextPath("https://attacker.example/steal", origin)).toBe("/dashboard");
  });

  it("rejects protocol-relative and backslash destinations", () => {
    expect(getSafeNextPath("//attacker.example/steal", origin)).toBe("/dashboard");
    expect(getSafeNextPath("/" + String.fromCharCode(92) + "attacker.example/steal", origin)).toBe("/dashboard");
  });

  it("rejects embedded tabs, newlines and other control characters", () => {
    expect(getSafeNextPath("/dashboard/" + String.fromCharCode(9) + "settings", origin)).toBe("/dashboard");
    expect(getSafeNextPath("/dashboard/" + String.fromCharCode(10) + "settings", origin)).toBe("/dashboard");
    expect(getSafeNextPath("/dashboard/" + String.fromCharCode(1) + "settings", origin)).toBe("/dashboard");
  });

  it("rejects malformed values and invalid application origins", () => {
    expect(getSafeNextPath(null, origin)).toBe("/dashboard");
    expect(getSafeNextPath("dashboard", origin)).toBe("/dashboard");
    expect(getSafeNextPath("/dashboard", "not-an-origin")).toBe("/dashboard");
  });
});
