import { describe, expect, it } from "vitest";
import { formatRemainingDuration, formatRemainingTime } from "@/features/sites/access-duration";

describe("shared access duration formatting", () => {
  it("uses singular and plural day labels", () => {
    expect(formatRemainingDuration(24 * 60 * 60 * 1000)).toBe("1 day remaining");
    expect(formatRemainingDuration(30 * 24 * 60 * 60 * 1000)).toBe("30 days remaining");
  });
  it("shows hours and minutes below one day", () => {
    expect(formatRemainingDuration((11 * 60 + 34) * 60 * 1000)).toBe("11h 34m remaining");
  });
  it("uses readable minute labels below one hour", () => {
    expect(formatRemainingDuration(45 * 60 * 1000)).toBe("45 minutes remaining");
    expect(formatRemainingDuration(60 * 1000)).toBe("1 minute remaining");
  });
  it("distinguishes expired and unavailable access", () => {
    expect(formatRemainingDuration(0)).toBe("Access expired");
    expect(formatRemainingDuration(Number.NaN)).toBe("remaining time unavailable");
    expect(formatRemainingTime("not-a-date", "2026-12-25T00:00:00.000Z")).toBe("remaining time unavailable");
  });
  it("calculates from the supplied server timestamp", () => {
    expect(formatRemainingTime("2026-12-25T11:34:00.000Z", "2026-12-25T00:00:00.000Z")).toBe("11h 34m remaining");
  });
});
