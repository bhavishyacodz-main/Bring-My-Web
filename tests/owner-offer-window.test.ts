import { describe, expect, it } from "vitest";
import { normalizeOfferWindow } from "@/features/billing/owner-offer-console";

describe("owner offer date window", () => {
  it("normalizes a valid local date-time window to ISO timestamps", () => {
    const result = normalizeOfferWindow("2026-12-23T10:00", "2026-12-24T10:00");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Number.isFinite(Date.parse(result.startsAt))).toBe(true);
      expect(Number.isFinite(Date.parse(result.expiresAt))).toBe(true);
      expect(Date.parse(result.expiresAt)).toBeGreaterThan(Date.parse(result.startsAt));
    }
  });

  it("rejects missing or invalid date-time values without throwing", () => {
    expect(normalizeOfferWindow("", "2026-12-24T10:00")).toEqual({
      ok: false,
      error: "Enter valid start and expiry dates for this offer.",
    });
    expect(normalizeOfferWindow("not-a-date", "2026-12-24T10:00").ok).toBe(false);
  });

  it("rejects an expiry that is not later than the start", () => {
    expect(normalizeOfferWindow("2026-12-24T10:00", "2026-12-24T10:00")).toEqual({
      ok: false,
      error: "The offer expiry must be later than its start time.",
    });
    expect(normalizeOfferWindow("2026-12-25T10:00", "2026-12-24T10:00").ok).toBe(false);
  });
});
