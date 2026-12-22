import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { isOwnerUserId } from "@/server/auth/require-owner";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("platform owner identity", () => {
  it("recognizes only the verified primary owner user ID", () => {
    expect(isOwnerUserId("fb2b2cea-8306-4326-b8a4-0d1c6a71f71d")).toBe(true);
    expect(isOwnerUserId("0720392b-9889-4b4b-9360-f26018708292")).toBe(false);
    expect(isOwnerUserId("another-user-id")).toBe(false);
  });

  it("supports additional server-configured owner IDs without granting access to other users", () => {
    vi.stubEnv("BRINGMYWEB_OWNER_USER_IDS", " first-owner , second-owner ,, ");
    expect(isOwnerUserId("first-owner")).toBe(true);
    expect(isOwnerUserId("second-owner")).toBe(true);
    expect(isOwnerUserId("third-owner")).toBe(false);
  });
});
