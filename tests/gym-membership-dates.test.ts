import { describe, expect, it } from "vitest";
import { addCalendarMonths, inclusiveMembershipExpiry, nextMembershipStart } from "@/features/gym/membership-dates";

describe("gym membership calendar dates", () => {
  it("clamps month-end starts to the last valid day", () => {
    expect(addCalendarMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addCalendarMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addCalendarMonths("2027-08-31", 3)).toBe("2027-11-30");
  });

  it("uses inclusive expiry dates for all plan lengths", () => {
    expect(inclusiveMembershipExpiry("2027-01-27", 1)).toBe("2027-02-26");
    expect(inclusiveMembershipExpiry("2027-01-27", 3)).toBe("2027-04-26");
    expect(inclusiveMembershipExpiry("2027-01-27", 6)).toBe("2027-07-26");
    expect(inclusiveMembershipExpiry("2027-01-27", 12)).toBe("2028-01-26");
    expect(inclusiveMembershipExpiry("2028-02-29", 12)).toBe("2029-02-27");
  });

  it("extends a current membership from the next day and restarts an expired one today", () => {
    expect(nextMembershipStart("2027-02-20", "2027-02-26")).toBe("2027-02-27");
    expect(nextMembershipStart("2027-02-20", "2027-02-19")).toBe("2027-02-20");
    expect(nextMembershipStart("2027-02-20", null)).toBe("2027-02-20");
  });

  it("rejects impossible calendar dates", () => {
    expect(() => inclusiveMembershipExpiry("2027-02-29", 1)).toThrow();
    expect(() => nextMembershipStart("2027-13-01", null)).toThrow();
  });
});
