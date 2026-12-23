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

function makeQuery(result: { data: unknown; error: unknown }) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "range"]) {
    query[method] = vi.fn(() => query);
  }
  query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return query;
}

function configureClient(options: {
  sites?: unknown[];
  siteEntitlements?: unknown[];
  accountEntitlement?: unknown;
  accountEntitlementError?: unknown;
} = {}) {
  const siteQuery = makeQuery({ data: options.sites ?? [{
    id: siteId,
    public_id: "BMW-WEB-BBBB",
    name: "Example site",
    slug: "example-site",
    template_id: "tpl_biostudio_v1",
    status: "draft",
    updated_at: "2026-12-22T00:00:00.000Z",
    published_version: 1,
  }], error: null });
  const deletionQuery = makeQuery({ data: [], error: null });
  const siteEntitlementQuery = makeQuery({ data: options.siteEntitlements ?? [], error: null });
  // listSitesForUser now also reads immutable per-template trial history.
  // Keep these table responses explicit so unexpected schema access still fails.
  const trialRedemptionQuery = makeQuery({ data: [], error: null });
  const firstPublicationQuery = makeQuery({ data: [], error: null });
  const from = vi.fn((table: string) => {
    if (table === "sites") return siteQuery;
    if (table === "site_deletion_requests") return deletionQuery;
    if (table === "site_publish_entitlements") return siteEntitlementQuery;
    if (table === "site_template_trial_redemptions") return trialRedemptionQuery;
    if (table === "site_template_first_publications") return firstPublicationQuery;
    throw new Error("Unexpected table: " + table);
  });
  const rpc = vi.fn().mockResolvedValue({
    data: options.accountEntitlement ?? [{ entitled: false, expires_at: null }],
    error: options.accountEntitlementError ?? null,
  });
  createClientMock.mockResolvedValue({ from, rpc });
  return { from, rpc, siteQuery };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("listSitesForUser publishing status", () => {
  it("keeps a published site active when the owner has a permanent account-level complimentary override", async () => {
    const { rpc } = configureClient({
      accountEntitlement: [{ entitled: true, expires_at: null }],
    });

    const sites = await listSitesForUser(userId);

    expect(rpc).toHaveBeenCalledWith("get_my_site_publication_entitlement", { p_site_id: siteId });
    expect(sites).toHaveLength(1);
    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBeUndefined();
  });

  it("keeps a published site active when the owner has a time-limited account-level override", async () => {
    const overrideExpiresAt = isoAfterDays(30);
    configureClient({
      accountEntitlement: [{ entitled: true, expires_at: overrideExpiresAt }],
    });

    const sites = await listSitesForUser(userId);

    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBe(overrideExpiresAt);
    expect(sites[0].publishingDaysRemaining).toBeGreaterThan(0);
  });

  it("marks a published site expired when neither account nor site-level access is active", async () => {
    configureClient({
      accountEntitlement: [{ entitled: false, expires_at: null }],
      siteEntitlements: [],
    });

    const sites = await listSitesForUser(userId);

    expect(sites[0].status).toBe("expired");
  });

  it("keeps a published site active when its own publishing entitlement is current", async () => {
    const expiresAt = isoAfterDays(30);
    const { rpc } = configureClient({
      siteEntitlements: [{
        site_id: siteId,
        starts_at: isoBeforeDays(3),
        expires_at: expiresAt,
      }],
    });

    const sites = await listSitesForUser(userId);

    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBe(expiresAt);
    expect(sites[0].publishingDaysRemaining).toBeGreaterThan(0);
    expect(rpc).toHaveBeenCalledWith("get_my_site_publication_entitlement", { p_site_id: siteId });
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
        site_id: siteId,
        starts_at: isoBeforeDays(3),
        expires_at: expiresAt,
      }],
      accountEntitlement: [{ entitled: false, expires_at: null }],
    });

    const sites = await listSitesForUser(userId);

    expect(sites.map((site) => site.status)).toEqual(["published", "expired"]);
    expect(sites[0].publishingExpiresAt).toBe(expiresAt);
    expect(sites[1].publishingExpiresAt).toBeUndefined();
  });

  it("retains the most recent expiry date when a published site has expired", async () => {
    const expiredAt = isoBeforeDays(3);
    configureClient({
      accountEntitlement: [{ entitled: false, expires_at: null }],
      siteEntitlements: [{
        site_id: siteId,
        starts_at: isoBeforeDays(30),
        expires_at: expiredAt,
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
    const scheduledStart = currentExpiry;
    configureClient({
      siteEntitlements: [
        {
          site_id: siteId,
          source: "payment",
          starts_at: isoBeforeDays(1),
          expires_at: currentExpiry,
          plan_duration_days: 30,
          price_paid_inr: 299,
        },
        {
          site_id: siteId,
          source: "payment",
          starts_at: scheduledStart,
          expires_at: scheduledExpiry,
          plan_duration_days: 180,
          price_paid_inr: 749,
        },
      ],
    });

    const [summary] = await listSitesForUser(userId);

    expect(summary.currentPublishingExpiresAt).toBe(currentExpiry);
    expect(summary.currentPublishingDaysRemaining).toBeGreaterThan(0);
    expect(summary.publishingExpiresAt).toBe(scheduledExpiry);
    expect(summary.publishingDaysRemaining).toBeGreaterThan(summary.currentPublishingDaysRemaining!);
    expect(summary.upcomingPublishingPlans).toEqual([{
      startsAt: scheduledStart,
      expiresAt: scheduledExpiry,
      durationDays: 180,
      amountInr: 749,
    }]);
  });

  it("shows the furthest scheduled renewal expiry while current access remains active", async () => {
    const activeExpiry = isoAfterDays(30);
    const scheduledExpiry = isoAfterDays(60);
    configureClient({
      siteEntitlements: [
        {
          site_id: siteId,
          starts_at: isoBeforeDays(3),
          expires_at: activeExpiry,
        },
        {
          site_id: siteId,
          starts_at: activeExpiry,
          expires_at: scheduledExpiry,
        },
      ],
    });

    const sites = await listSitesForUser(userId);

    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBe(scheduledExpiry);
    expect(sites[0].publishingDaysRemaining).toBeGreaterThan(0);
  });


  it("shows a future-only purchased entitlement without treating it as active access", async () => {
    const startsAt = isoAfterDays(10);
    const expiresAt = isoAfterDays(190);
    configureClient({
      siteEntitlements: [{
        site_id: siteId,
        source: "payment",
        starts_at: startsAt,
        expires_at: expiresAt,
        plan_duration_days: 180,
        price_paid_inr: 749,
      }],
      accountEntitlement: [{ entitled: false, expires_at: null }],
    });

    const [summary] = await listSitesForUser(userId);

    expect(summary.status).toBe("expired");
    expect(summary.currentPublishingExpiresAt).toBeUndefined();
    expect(summary.publishingExpiresAt).toBe(expiresAt);
    expect(summary.publishingDaysRemaining).toBeGreaterThan(0);
    expect(summary.upcomingPublishingPlans?.[0]).toMatchObject({
      startsAt,
      expiresAt,
      durationDays: 180,
      amountInr: 749,
    });
  });

  it("does not show a false expiry countdown when a permanent account override is active", async () => {
    configureClient({
      siteEntitlements: [{
        site_id: siteId,
        starts_at: isoBeforeDays(30),
        expires_at: isoAfterDays(7),
      }],
      accountEntitlement: [{ entitled: true, expires_at: null }],
    });

    const sites = await listSitesForUser(userId);

    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBeUndefined();
    expect(sites[0].publishingDaysRemaining).toBeUndefined();
  });

  it("uses a later time-limited account override for the expiry countdown", async () => {
    const overrideExpiresAt = isoAfterDays(30);
    configureClient({
      siteEntitlements: [{
        site_id: siteId,
        starts_at: isoBeforeDays(30),
        expires_at: isoAfterDays(7),
      }],
      accountEntitlement: [{ entitled: true, expires_at: overrideExpiresAt }],
    });

    const sites = await listSitesForUser(userId);

    expect(sites[0].status).toBe("published");
    expect(sites[0].publishingExpiresAt).toBe(overrideExpiresAt);
    expect(sites[0].publishingDaysRemaining).toBeGreaterThan(0);
  });

});