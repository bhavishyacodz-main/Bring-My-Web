import { describe, expect, it } from "vitest";
import { formatPlanDuration } from "@/features/billing/format-plan-duration";
describe("publishing plan duration labels", () => {
  it.each([[30, "1 month"], [90, "3 months"], [180, "6 months"], [365, "1 year"], [7, "7 days"], [15, "15 days"], [60, "60 days"]])("formats %i days accurately", (days, label) => expect(formatPlanDuration(days)).toBe(label));
  it("rejects invalid durations", () => { expect(formatPlanDuration(0)).toBe("duration unavailable"); expect(formatPlanDuration(1.5)).toBe("duration unavailable"); });
});
