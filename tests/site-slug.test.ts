import { describe, expect, it } from "vitest";
import { makeSiteSlug } from "@/server/sites/site-slug";

describe("site slug generation", () => {
  const uuid = "12345678-1234-4234-8234-123456789abc";

  it("uses the complete UUID suffix to keep generated slugs collision-resistant", () => {
    expect(makeSiteSlug("My Store", uuid)).toBe("my-store-12345678123442348234123456789abc");
  });

  it("keeps the complete slug within the database's 64-character limit", () => {
    const slug = makeSiteSlug("A".repeat(100), uuid);
    expect(slug).toHaveLength(64);
    expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("normalizes diacritics and falls back safely when a name has no ASCII letters", () => {
    expect(makeSiteSlug("Café", uuid)).toBe("cafe-12345678123442348234123456789abc");
    expect(makeSiteSlug("!!!", uuid)).toBe("website-12345678123442348234123456789abc");
  });

  it("rejects malformed injected UUIDs", () => {
    expect(() => makeSiteSlug("Store", "not-a-uuid")).toThrow("valid UUID");
  });
});
