import { describe, expect, it } from "vitest";
import { getAccountRecoveryMethod } from "@/server/auth/recovery-method";

describe("account recovery method", () => {
  it("prefers linked Google verification for Google-first accounts", () => {
    expect(getAccountRecoveryMethod({ app_metadata: { provider: "google" }, identities: [{ provider: "google" }] })).toBe("google");
  });

  it("uses Google when it is linked to an existing email account", () => {
    expect(getAccountRecoveryMethod({ app_metadata: { provider: "email" }, identities: [{ provider: "email" }, { provider: "google" }] })).toBe("google");
  });

  it("retains password recovery for email-only accounts", () => {
    expect(getAccountRecoveryMethod({ app_metadata: { provider: "email" }, identities: [{ provider: "email" }] })).toBe("password");
  });

  it("does not invent a recovery method for unknown providers", () => {
    expect(getAccountRecoveryMethod({ app_metadata: { provider: "unknown" }, identities: [] })).toBe("unsupported");
    expect(getAccountRecoveryMethod(null)).toBe("unsupported");
  });
});
