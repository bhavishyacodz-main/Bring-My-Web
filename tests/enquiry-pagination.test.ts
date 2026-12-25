import { describe, expect, it } from "vitest";
import { selectNearestBackwardPage } from "@/features/sites/enquiry-pagination";

describe("selectNearestBackwardPage", () => {
  it("selects the 25 rows nearest the cursor before reversing for display", () => {
    const rows = Array.from({ length: 60 }, (_, index) => index + 1);
    expect(selectNearestBackwardPage(rows, 25)).toEqual(Array.from({ length: 25 }, (_, index) => 25 - index));
  });
  it("preserves stable tie ordering when timestamps are equal", () => {
    const rows = Array.from({ length: 60 }, (_, index) => ({
      createdAt: "2026-12-25T10:00:00.000Z",
      id: String(60 - index).padStart(3, "0"),
    }));
    const page = selectNearestBackwardPage(rows, 25);
    expect(page).toHaveLength(25);
    expect(page[0]?.id).toBe("036");
    expect(page.at(-1)?.id).toBe("060");
  });
  it("handles a short final page and invalid page sizes", () => {
    expect(selectNearestBackwardPage([1, 2, 3], 25)).toEqual([3, 2, 1]);
    expect(selectNearestBackwardPage([1, 2, 3], 0)).toEqual([]);
  });
});
