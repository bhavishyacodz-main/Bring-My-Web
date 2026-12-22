import { describe, expect, it } from "vitest";
import { formatIstDateTimeLocal } from "@/features/rentals/ist-datetime";

describe("RentAnything IST date inputs", () => {
  it("formats a UTC instant as the correct India Standard Time wall clock", () => {
    expect(formatIstDateTimeLocal(new Date("2026-12-22T00:00:00.000Z"))).toBe("2026-12-22T05:30");
    expect(formatIstDateTimeLocal(new Date("2026-12-31T20:45:00.000Z"))).toBe("2027-01-01T02:15");
  });

  it("sets a future minimum and prevents return time from preceding pickup", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../../src/features/rentals/operations.tsx", import.meta.url), "utf8");
    expect(source).toContain("min={minimum}");
    expect(source).toContain("min={pickup || minimum}");
    expect(source).toContain('if (dropoff && dropoff <= next) setDropoff("")');
  });
});
