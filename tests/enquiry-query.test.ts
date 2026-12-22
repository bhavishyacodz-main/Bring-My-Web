import { describe, expect, it } from "vitest";
import { resolveEnquirySiteFilter } from "@/features/sites/enquiry-query";

describe("resolveEnquirySiteFilter", () => {
  const allowed = ["site-a", "site-b"];
  it("allows an omitted or empty filter", () => {
    expect(resolveEnquirySiteFilter(undefined, allowed)).toEqual({ siteId: "", invalid: false });
    expect(resolveEnquirySiteFilter("", allowed)).toEqual({ siteId: "", invalid: false });
  });
  it("accepts one known SkillBridge site", () => {
    expect(resolveEnquirySiteFilter("site-a", allowed)).toEqual({ siteId: "site-a", invalid: false });
  });
  it("rejects unknown site IDs", () => {
    expect(resolveEnquirySiteFilter("other-site", allowed)).toEqual({ siteId: "", invalid: true });
  });
  it("rejects repeated site parameters rather than widening the query", () => {
    expect(resolveEnquirySiteFilter(["site-a", "site-b"], allowed)).toEqual({ siteId: "", invalid: true });
  });
});
