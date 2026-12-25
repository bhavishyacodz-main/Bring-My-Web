import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));

import { listSitesForUser } from "@/server/sites/list-sites";

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const siteId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const secondSiteId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const isoAfterDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const isoBeforeDays = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

function configureClient(options: {
  sites?: unknown[];
  siteEntitlements?: unknown[];
  accountEntitlement?: unknown;
  deletionRequests?: unknown[];
  trials?: unknown[];
  firstPublications?: unknown[];
  serverNow?: unknown;
  unreadCounts?: unknown;
} = {}) {
  const data = {
    sites: options.sites ?? [{
      id: siteId,
      public_id: "BMW-WEB-BBBB",
      name: "Example site",
      slug: "example-site",
      template_id: "tpl_biostudio_v1",
      status: "draft",
      updated_at: "2026-12-22T00:00:00.000Z",
      published_version: 1,
    }],
    deletion_requests: options.deletionRequests ?? [],
    entitlements: options.siteEntitlements ?? [],
    trials: options.trials ?? [],
    first_publications: options.firstPublications ?? [],
    account_entitlement: options.accountEntitlement ?? { entitled: false, expires_at: null },
    ...(Object.prototype.hasOwnProperty.call(options, "unreadCounts") ? { unread_counts: options.unreadCounts } : {}),
    server_now: Object.prototype.hasOwnProperty.call(options, "serverNow") ? options.serverNow : new Date().toISOString(),
  };
  const rpc = vi.fn().mockResolvedValue({ data, error: null });
  createClientMock.mockResolvedValue({ rpc });
  return { rpc };
}

beforeEach(() => vi.clearAllMocks());

describe("listSitesForUser publishing status", () => {
  it("uses one owner-scoped overview request instead of separate table queries", async () => {
    const { rpc } = configureClient();
    await listSitesForUser(userId);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_my_sites_overview");
  });

  it("maps complete batched unread counts to their own websites, including zero counts", async () => {
    configureClient({
      sites: [
        { id: siteId, public_id: "BMW-WEB-BBBB", name: "First", slug: "first", template_id: "tpl_biostudio_v1", status: "draft", updated_at: "2026-12-22T00:00:00.000Z", published_version: null },
        { id: secondSiteId, public_id: "BMW-WEB-CCCC", name: "Second", slug: "second", template_id: "tpl_skillbridge_education_v1", status: "draft", updated_at: "2026-12-21T00:00:00.000Z", published_version: null },
      ],
      unreadCounts: [{ site_id: siteId, count: 4 }, { site_id: secondSiteId, count: 0 }],
    });
    const sites = await listSitesForUser(userId);
    expect(sites.map(site => site.unreadEnquiryCount)).toEqual([4, 0]);
  });

  it("does not expose partial or duplicate unread counts as trustworthy values", async () => {
    configureClient({
      sites: [
        { id: siteId, public_id: "BMW-WEB-BBBB", name: "First", slug: "first", template_id: "tpl_biostudio_v1", status: "draft", updated_at: "2026-12-22T00:00:00.000Z", published_version: null },
        { id: secondSiteId, public_id: "BMW-WEB-CCCC", name: "Second", slug: "second", template_id: "tpl_skillbridge_education_v1", status: "draft", updated_at: "2026-12-21T00:00:00.000Z", published_version: null },
      ],
      unreadCounts: [{ site_id: siteId, count: 4 }, { site_id: siteId, count: 5 }],
    });
    const sites = await listSitesForUser(userId);
    expect(sites.every(site => site.unreadEnquiryCount === undefined)).toBe(true);
  });

  it("keeps a published site active when the owner has a permanent account-level complimentary override", async () => {
    configureClient({ accountEntitlement: { entitled: true, expires_at: null, entitlement_source: "complimentary_override" } });
    const sites = await listSitesForUser(userId);
    expect(sites).toHaveLength(1);
    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBeUndefined();
    expect(sites[0].accountComplimentaryPermanent).toBe(true);
  });

  it("keeps a published site active when the owner has a time-limited account-level override", async () => {
    const overrideExpiresAt = isoAfterDays(30);
    configureClient({ accountEntitlement: { entitled: true, expires_at: overrideExpiresAt, entitlement_source: "complimentary_override" } });
    const sites = await listSitesForUser(userId);
    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBe(overrideExpiresAt);
    expect(sites[0].publishingDaysRemaining).toBeGreaterThan(0);
    expect(sites[0].accountComplimentaryPermanent).toBe(false);
  });

  it("applies a shorter account override only to websites that need it", async () => {
    const paidExpiry = isoAfterDays(30);
    const overrideExpiry = isoAfterDays(10);
    configureClient({
      sites: [
        {
          id: siteId, public_id: "BMW-WEB-BBBB", name: "Paid site", slug: "paid-site",
          template_id: "tpl_biostudio_v1", status: "draft",
          updated_at: "2026-12-22T00:00:00.000Z", published_version: 1,
        },
        {
          id: secondSiteId, public_id: "BMW-WEB-CCCC", name: "Override site", slug: "override-site",
          template_id: "tpl_skillbridge_education_v1", status: "draft",
          updated_at: "2026-12-21T00:00:00.000Z", published_version: 1,
        },
      ],
      siteEntitlements: [{
        site_id: siteId, source: "payment", starts_at: isoBeforeDays(1), expires_at: paidExpiry,
        plan_duration_days: 30, price_paid_inr: 299,
      }],
      accountEntitlement: { entitled: true, expires_at: overrideExpiry, entitlement_source: "complimentary_override" },
    });
    const sites = await listSitesForUser(userId);
    expect(sites.map(site => site.status)).toEqual(["published", "published"]);
    expect(sites[0].publishingEntitlementSource).toBe("payment");
    expect(sites[0].currentPublishingExpiresAt).toBe(paidExpiry);
    expect(sites[1].publishingEntitlementSource).toBe("complimentary_override");
    expect(sites[1].currentPublishingExpiresAt).toBe(overrideExpiry);
  });

  it("uses a longer account override only for the sites whose paid coverage it extends", async () => {
    const paidExpiry = isoAfterDays(30);
    const overrideExpiry = isoAfterDays(60);
    configureClient({
      sites: [
        {
          id: siteId, public_id: "BMW-WEB-BBBB", name: "Paid site", slug: "paid-site",
          template_id: "tpl_biostudio_v1", status: "draft",
          updated_at: "2026-12-22T00:00:00.000Z", published_version: 1,
        },
        {
          id: secondSiteId, public_id: "BMW-WEB-CCCC", name: "Override site", slug: "override-site",
          template_id: "tpl_skillbridge_education_v1", status: "draft",
          updated_at: "2026-12-21T00:00:00.000Z", published_version: 1,
        },
      ],
      siteEntitlements: [{
        site_id: siteId, source: "payment", starts_at: isoBeforeDays(1), expires_at: paidExpiry,
        plan_duration_days: 30, price_paid_inr: 299,
      }],
      accountEntitlement: { entitled: true, expires_at: overrideExpiry, entitlement_source: "complimentary_override" },
    });
    const sites = await listSitesForUser(userId);
    expect(sites[0].publishingEntitlementSource).toBe("complimentary_override");
    expect(sites[0].currentPublishingExpiresAt).toBe(overrideExpiry);
    expect(sites[0].latestPurchasedPublishingExpiresAt).toBe(paidExpiry);
    expect(sites[1].publishingEntitlementSource).toBe("complimentary_override");
  });

  it("marks a published site expired when neither account nor site-level access is active", async () => {
    configureClient({ accountEntitlement: { entitled: false, expires_at: null } });
    const sites = await listSitesForUser(userId);
    expect(sites[0].status).toBe("expired");
  });

  it("keeps a published site active when its own publishing entitlement is current", async () => {
    const expiresAt = isoAfterDays(30);
    configureClient({
      siteEntitlements: [{
        site_id: siteId, source: "payment", starts_at: isoBeforeDays(3), expires_at: expiresAt,
        plan_duration_days: 30, price_paid_inr: 299,
      }],
    });
    const sites = await listSitesForUser(userId);
    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBe(expiresAt);
    expect(sites[0].publishingDaysRemaining).toBeGreaterThan(0);
    expect(sites[0].publishingEntitlementSource).toBe("payment");
  });

  it("does not extend one site's paid entitlement to another site without an account override", async () => {
    const expiresAt = isoAfterDays(30);
    configureClient({
      sites: [
        {
          id: siteId, public_id: "BMW-WEB-BBBB", name: "Paid site", slug: "paid-site",
          template_id: "tpl_biostudio_v1", status: "draft",
          updated_at: "2026-12-22T00:00:00.000Z", published_version: 1,
        },
        {
          id: secondSiteId, public_id: "BMW-WEB-CCCC", name: "Expired site", slug: "expired-site",
          template_id: "tpl_skillbridge_education_v1", status: "draft",
          updated_at: "2026-12-21T00:00:00.000Z", published_version: 1,
        },
      ],
      siteEntitlements: [{
        site_id: siteId, source: "payment", starts_at: isoBeforeDays(3), expires_at: expiresAt,
        plan_duration_days: 30, price_paid_inr: 299,
      }],
    });
    const sites = await listSitesForUser(userId);
    expect(sites.map((site) => site.status)).toEqual(["published", "expired"]);
    expect(sites[0].publishingExpiresAt).toBe(expiresAt);
    expect(sites[1].publishingExpiresAt).toBeUndefined();
  });

  it("retains the most recent expiry date when a published site has expired", async () => {
    const expiredAt = isoBeforeDays(3);
    configureClient({
      siteEntitlements: [{
        site_id: siteId, source: "payment", starts_at: isoBeforeDays(30), expires_at: expiredAt,
        plan_duration_days: 30, price_paid_inr: 299,
      }],
    });
    const sites = await listSitesForUser(userId);
    expect(sites[0].status).toBe("expired");
    expect(sites[0].publishingExpiresAt).toBe(expiredAt);
    expect(sites[0].publishingDaysRemaining).toBeUndefined();
  });

  it("separates current validity from future purchased renewal time", async () => {
    const currentExpiry = isoAfterDays(29);
    const scheduledExpiry = isoAfterDays(209);
    configureClient({
      siteEntitlements: [
        {
          site_id: siteId, source: "payment", starts_at: isoBeforeDays(1), expires_at: currentExpiry,
          plan_duration_days: 30, price_paid_inr: 299,
        },
        {
          site_id: siteId, source: "payment", starts_at: currentExpiry, expires_at: scheduledExpiry,
          plan_duration_days: 180, price_paid_inr: 749,
        },
      ],
    });
    const [summary] = await listSitesForUser(userId);
    expect(summary.currentPublishingExpiresAt).toBe(currentExpiry);
    expect(summary.currentPublishingDaysRemaining).toBeGreaterThan(0);
    expect(summary.publishingExpiresAt).toBe(scheduledExpiry);
    expect(summary.publishingDaysRemaining).toBeGreaterThan(summary.currentPublishingDaysRemaining!);
    expect(summary.upcomingPublishingPlans).toEqual([{
      startsAt: currentExpiry, expiresAt: scheduledExpiry, durationDays: 180, amountInr: 749,
    }]);
  });

  it("shows a future-only entitlement without treating it as active access", async () => {
    const startsAt = isoAfterDays(10);
    const expiresAt = isoAfterDays(190);
    configureClient({
      siteEntitlements: [{
        site_id: siteId, source: "payment", starts_at: startsAt, expires_at: expiresAt,
        plan_duration_days: 180, price_paid_inr: 749,
      }],
    });
    const [summary] = await listSitesForUser(userId);
    expect(summary.status).toBe("expired");
    expect(summary.currentPublishingExpiresAt).toBeUndefined();
    expect(summary.publishingExpiresAt).toBe(expiresAt);
    expect(summary.publishingDaysRemaining).toBeUndefined();
    expect(summary.continuousPublishingExpiresAt).toBeUndefined();
    expect(summary.upcomingPublishingPlans?.[0]).toMatchObject({
      startsAt, expiresAt, durationDays: 180, amountInr: 749,
    });
  });

  it("keeps a site published during its own active template trial", async () => {
    configureClient({
      trials: [{ template_id: "tpl_biostudio_v1", activated_at: isoBeforeDays(1), expires_at: isoAfterDays(1) }],
      firstPublications: [{ template_id: "tpl_biostudio_v1", entitlement_source: "trial" }],
      accountEntitlement: { entitled: true, expires_at: null, entitlement_source: null },
    });
    const [summary] = await listSitesForUser(userId);
    expect(summary.status).toBe("published");
    expect(summary.trialUsed).toBe(true);
    expect(summary.trialStartedAt).toBeTruthy();
    expect(summary.trialExpiresAt).toBeTruthy();
    expect(summary.firstPublicationSource).toBe("trial");
    expect(summary.trialStatusAvailable).toBe(true);
    expect(summary.accountComplimentaryPermanent).toBe(false);
  });

  it("does not let one template's trial extend another template's published site", async () => {
    configureClient({
      sites: [
        {
          id: siteId, public_id: "BMW-WEB-BBBB", name: "Bio site", slug: "bio-site",
          template_id: "tpl_biostudio_v1", status: "draft",
          updated_at: "2026-12-22T00:00:00.000Z", published_version: 1,
        },
        {
          id: secondSiteId, public_id: "BMW-WEB-CCCC", name: "Skill site", slug: "skill-site",
          template_id: "tpl_skillbridge_education_v1", status: "draft",
          updated_at: "2026-12-21T00:00:00.000Z", published_version: 1,
        },
      ],
      trials: [{ template_id: "tpl_biostudio_v1", activated_at: isoBeforeDays(1), expires_at: isoAfterDays(1) }],
      accountEntitlement: { entitled: false, expires_at: null, entitlement_source: null },
    });
    const sites = await listSitesForUser(userId);
    expect(sites.map((site) => site.status)).toEqual(["published", "expired"]);
  });

  it("marks the overview time as unavailable instead of trusting an invalid timestamp", async () => {
    configureClient({ serverNow: "not-a-timestamp" });
    const [summary] = await listSitesForUser(userId);
    expect(summary.status).toBe("unknown");
    expect(summary.trialStatusAvailable).toBe(false);
    expect(summary.currentPublishingDaysRemaining).toBeUndefined();
  });

  it("rejects deletion records with invalid recovery deadlines", async () => {
    configureClient({
      deletionRequests: [{ site_id: siteId, requested_at: isoBeforeDays(1), grace_until: "not-a-date" }],
    });
    await expect(listSitesForUser(userId)).rejects.toThrow("Your website overview is incomplete");
  });

  it("rejects entitlement records belonging to a different website", async () => {
    configureClient({
      siteEntitlements: [{
        site_id: secondSiteId, source: "payment", starts_at: isoBeforeDays(1), expires_at: isoAfterDays(10),
        plan_duration_days: 30, price_paid_inr: 299,
      }],
    });
    await expect(listSitesForUser(userId)).rejects.toThrow("inconsistent website records");
  });

  it("rejects trial records with invalid windows", async () => {
    configureClient({
      trials: [{ template_id: "tpl_biostudio_v1", activated_at: isoAfterDays(2), expires_at: isoAfterDays(1) }],
    });
    await expect(listSitesForUser(userId)).rejects.toThrow("Your website overview is incomplete");
  });

  it("preserves pending deletion metadata", async () => {
    const requestedAt = isoBeforeDays(1);
    const graceUntil = isoAfterDays(6);
    configureClient({
      deletionRequests: [{ site_id: siteId, requested_at: requestedAt, grace_until: graceUntil }],
    });
    const [summary] = await listSitesForUser(userId);
    expect(summary.deletion).toEqual({ requestedAt, graceUntil });
  });
});
