import { describe, expect, it } from "vitest";
import type { SiteSummary } from "@/features/sites/site-types";
import {
  compareWorkspaceSites,
  countWorkspaceSiteCategories,
  getWorkspaceSiteCategory,
  getWorkspaceSiteStatusLabel,
  matchesWorkspaceSiteFilter,
  matchesWorkspaceSiteSearch,
} from "@/features/sites/workspace-site-utils";

function site(overrides: Partial<SiteSummary> = {}): SiteSummary {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    publicId: "BMW-WEB-00000001",
    name: "Alpha",
    slug: "alpha",
    templateId: "tpl_biostudio_v1",
    status: "draft",
    updatedAt: "2026-12-22T10:00:00.000Z",
    ...overrides,
  };
}

describe("workspace site status rules", () => {
  it("does not silently classify unknown statuses as drafts", () => {
    expect(getWorkspaceSiteCategory("unexpected")).toBe("unknown");
    expect(getWorkspaceSiteStatusLabel("unexpected")).toBe("Status unavailable");
  });

  it("keeps draft, pending, expired, published and unknown filters distinct", () => {
    const draft = site({ status: "draft" });
    const pending = site({ status: "payment_pending" });
    const expired = site({ status: "expired" });
    const published = site({ status: "published" });
    const unknown = site({ status: "new_status" });

    expect(matchesWorkspaceSiteFilter(draft, "draft")).toBe(true);
    expect(matchesWorkspaceSiteFilter(draft, "unconfirmed")).toBe(false);
    expect(matchesWorkspaceSiteFilter(pending, "unconfirmed")).toBe(true);
    expect(matchesWorkspaceSiteFilter(expired, "unconfirmed")).toBe(false);
    expect(matchesWorkspaceSiteFilter(published, "unconfirmed")).toBe(false);
    expect(matchesWorkspaceSiteFilter(unknown, "unconfirmed")).toBe(true);
  });

  it("keeps deletion-pending websites out of published and draft filters", () => {
    const pending = site({ status: "published" });
    expect(getWorkspaceSiteCategory(pending.status, true)).toBe("pending");
    expect(matchesWorkspaceSiteFilter({ ...pending, deletion: { requestedAt: "2026-12-22T10:00:00.000Z", graceUntil: "2027-01-05T10:00:00.000Z" } }, "published")).toBe(false);
    expect(matchesWorkspaceSiteFilter({ ...pending, deletion: { requestedAt: "2026-12-22T10:00:00.000Z", graceUntil: "2027-01-05T10:00:00.000Z" } }, "unconfirmed")).toBe(true);
  });

  it("counts every status category exactly once", () => {
    expect(countWorkspaceSiteCategories([
      site({ status: "draft" }),
      site({ status: "payment_pending" }),
      site({ status: "expired" }),
      site({ status: "published" }),
      site({ status: "legacy_unknown" }),
    ])).toEqual({ published: 1, draft: 1, expired: 1, pending: 1, unknown: 1 });
  });
});

describe("workspace site search and sorting", () => {
  it("matches the public route and public support reference", () => {
    const value = site();
    expect(matchesWorkspaceSiteSearch(value, "/s/" + value.id)).toBe(true);
    expect(matchesWorkspaceSiteSearch(value, value.publicId)).toBe(true);
  });

  it("finds Gym Membership Manager sites by their template name", () => {
    const gym = site({ templateId: "tpl_gym_membership_manager_v1" });
    expect(matchesWorkspaceSiteSearch(gym, "Gym Membership Manager")).toBe(true);
    expect(matchesWorkspaceSiteSearch(gym, "gym")).toBe(true);
  });

  it("sorts names with a stable case-insensitive numeric collator", () => {
    const a = site({ id: "a", name: "Site 2" });
    const b = site({ id: "b", name: "site 10" });
    expect(compareWorkspaceSites(a, b, "name")).toBeLessThan(0);
  });

  it("places invalid update timestamps after valid timestamps", () => {
    const valid = site({ id: "a", updatedAt: "2026-12-22T10:00:00.000Z" });
    const invalid = site({ id: "b", updatedAt: "not-a-date" });
    expect(compareWorkspaceSites(valid, invalid, "updated")).toBeLessThan(0);
  });

  it("uses the site ID as a deterministic tie-breaker", () => {
    const a = site({ id: "a", updatedAt: "invalid" });
    const b = site({ id: "b", updatedAt: "invalid" });
    expect(compareWorkspaceSites(a, b, "updated")).toBeLessThan(0);
    expect(compareWorkspaceSites(a, b, "status")).toBeLessThan(0);
  });
});
