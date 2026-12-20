import { describe, expect, it } from "vitest";
import vectors from "./fixtures/customer-url-v1.json";
import { isSafeCustomerUrl, safeCustomerHref } from "@/features/templates/customer-url";

describe("portable customer URL contract v1", () => {
  it.each(vectors.accepted)("$name", ({ value, valid }) => {
    expect(isSafeCustomerUrl(value)).toBe(valid);
  });

  it("preserves accepted values without normalization", () => {
    expect(safeCustomerHref("HTTPS://example.com/path")).toBe("HTTPS://example.com/path");
    expect(safeCustomerHref("#sec_contact_info")).toBe("#sec_contact_info");
  });

  it("uses an inert caller-provided fallback for rejected values", () => {
    expect(safeCustomerHref("javascript:alert(1)", "#")).toBe("#");
    expect(safeCustomerHref(null, "")).toBe("");
  });
});
