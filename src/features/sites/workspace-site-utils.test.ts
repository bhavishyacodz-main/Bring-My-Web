import { describe, expect, it } from "vitest";
import type { SiteSummary } from "./site-types";
import {
  compareWorkspaceSites,
  countWorkspaceSiteCategories,
  getWorkspaceSitePublicPath,
  matchesWorkspaceSiteFilter,
  matchesWorkspaceSiteSearch,
} from "./workspace-site-utils";

const site = (overrides: Partial<SiteSummary> = {}): SiteSummary => ({
  id: "11111111-1111-4111-8111-111111111111",
  publicId: "BMW-WEB-ABC12345",
  publicSlug: "fitness-club-abc12345",
  name: "Fitness Club",
  slug: "fitness-club",
  templateId: "tpl_gym_membership_manager_v1",
  status: "published",
  updatedAt: "2026-12-25T10:00:00.000Z",
  ...overrides,
});

describe("My Sites filters and search", () => {
  it("counts deletion-pending websites as needing attention", () => {
    const sites = [
      site({ deletion: { requestedAt: "2026-12-25T10:00:00Z", graceUntil: "2027-01-01T10:00:00Z" } }),
      site({ id: "22222222-2222-4222-8222-222222222222", status: "payment_pending", deletion: undefined }),
      site({ id: "33333333-3333-4333-8333-333333333333", status: "mystery_state", deletion: undefined }),
    ];
    expect(countWorkspaceSiteCategories(sites)).toMatchObject({ pending: 2, unknown: 1 });
    expect(matchesWorkspaceSiteFilter(sites[0], "unconfirmed")).toBe(true);
  });

  it("builds the public path from the customer-facing slug", () => {
    expect(getWorkspaceSitePublicPath(site())).toBe("/s/fitness-club-abc12345");
  });

  it("matches a full pasted public URL and its public path", () => {
    const current = site();
    expect(matchesWorkspaceSiteSearch(current, "https://bringmyweb.in/s/fitness-club-abc12345")).toBe(true);
    expect(matchesWorkspaceSiteSearch(current, "/s/fitness-club-abc12345")).toBe(true);
  });

  it("prioritizes unknown and pending states before published sites", () => {
    const pending = site({ id: "22222222-2222-4222-8222-222222222222", status: "payment_pending" });
    const unknown = site({ id: "33333333-3333-4333-8333-333333333333", status: "unknown" });
    expect(compareWorkspaceSites(pending, unknown, "status")).toBeLessThan(0);
    expect(compareWorkspaceSites(unknown, site(), "status")).toBeLessThan(0);
  });
});
