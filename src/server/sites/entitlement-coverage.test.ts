import { describe, expect, it } from "vitest";
import { getContinuousEntitlementExpiry } from "./entitlement-coverage";

const now = Date.parse("2026-12-25T10:00:00.000Z");

describe("getContinuousEntitlementExpiry", () => {
  it("includes a future purchase that begins before current access expires", () => {
    const expiry = getContinuousEntitlementExpiry([
      { startsAt: "2026-12-01T00:00:00.000Z", expiresAt: "2026-12-30T00:00:00.000Z" },
      { startsAt: "2026-12-29T00:00:00.000Z", expiresAt: "2027-06-27T00:00:00.000Z" },
    ], now);
    expect(expiry).toBe(Date.parse("2027-06-27T00:00:00.000Z"));
  });

  it("does not claim coverage across a gap between purchased periods", () => {
    const expiry = getContinuousEntitlementExpiry([
      { startsAt: "2026-12-01T00:00:00.000Z", expiresAt: "2026-12-30T00:00:00.000Z" },
      { startsAt: "2026-12-31T00:00:00.000Z", expiresAt: "2027-06-29T00:00:00.000Z" },
    ], now);
    expect(expiry).toBe(Date.parse("2026-12-30T00:00:00.000Z"));
  });

  it("returns no current coverage when all purchases start in the future", () => {
    expect(getContinuousEntitlementExpiry([
      { startsAt: "2026-12-26T00:00:00.000Z", expiresAt: "2027-01-25T00:00:00.000Z" },
    ], now)).toBeNull();
  });

  it("merges overlapping periods and ignores expired or malformed periods", () => {
    const expiry = getContinuousEntitlementExpiry([
      { startsAt: "2026-11-01T00:00:00.000Z", expiresAt: "2026-12-20T00:00:00.000Z" },
      { startsAt: "2026-12-20T00:00:00.000Z", expiresAt: "2026-12-28T00:00:00.000Z" },
      { startsAt: "not-a-date", expiresAt: "2027-01-01T00:00:00.000Z" },
    ], now);
    expect(expiry).toBe(Date.parse("2026-12-28T00:00:00.000Z"));
  });
});
