import { describe, expect, it } from "vitest";
import { formatIndiaTimestamp } from "@/features/designs/format-date";
import {
  MAX_PACKAGE_BYTES,
  MAX_SOURCE_BYTES,
  adaptHTML,
} from "@/features/designs/adapt-html";

describe("owner studio import limits and timestamps", () => {
  it("formats dates in fixed IST without locale-dependent casing", () => {
    expect(formatIndiaTimestamp("2026-12-31T09:58:34Z")).toBe(
      "31/12/2026, 15:28:34 IST",
    );
    expect(formatIndiaTimestamp("2026-12-31T21:00:00Z")).toBe(
      "01/01/2027, 02:30:00 IST",
    );
    expect(formatIndiaTimestamp("bad")).toBe("Date unavailable");
  });
  it("accepts a 5 MiB source budget separately from the saved package budget", () => {
    expect(MAX_SOURCE_BYTES).toBe(5 * 1024 * 1024);
    expect(MAX_PACKAGE_BYTES).toBe(256 * 1024);
    expect(() => adaptHTML("x".repeat(MAX_SOURCE_BYTES + 1))).toThrow("5 MB");
    expect(() => adaptHTML("é".repeat(MAX_SOURCE_BYTES / 2 + 1))).toThrow(
      "5 MB",
    );
  });
});
