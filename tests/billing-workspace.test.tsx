import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { BillingWorkspace } from "@/features/billing/billing-workspace";
import type { SiteSummary } from "@/features/sites/site-types";

vi.mock("@/features/auth/sign-out-button", () => ({ SignOutButton: () => null }));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useRouter: () => ({ refresh: vi.fn() }) };
});

const sites: SiteSummary[] = [
  { id: "site-bio", publicId: "BMW-WEB-BIO", name: "My Business Website", slug: "my-business", templateId: "tpl_biostudio_v1", status: "published", updatedAt: "2026-12-20T00:00:00.000Z" },
  { id: "site-skill", publicId: "BMW-WEB-SKILL", name: "My Coaching Website", slug: "my-coaching", templateId: "tpl_skillbridge_education_v1", status: "draft", updatedAt: "2026-12-20T00:00:00.000Z" },
];

const plan = {
  templateId: "tpl_biostudio_v1",
  durationDays: 30,
  priceInr: 199,
  limits: {
    storageMb: 100,
    trafficGbPer30Days: 10,
    productsOrServices: 20,
    courses: null,
    faculty: null,
    vehicles: null,
    drivers: null,
    enquiriesPer30Days: 50,
    enquiriesMode: "limited" as const,
    bookingRequestsPer30Days: null,
  },
  support: "standard" as const,
};

describe("Billing Centre", () => {
  it("shows website cards and makes the free-editing rule clear", () => {
    const html = renderToStaticMarkup(<BillingWorkspace sites={sites} plans={[plan]} />);
    expect(html).toContain("Choose your website");
    expect(html).toContain("Create and edit for free");
    expect(html).toContain("My Business Website");
    expect(html).toContain("My Coaching Website");
    expect(html).toContain("Offline");
    expect(html).toContain("Draft");
    expect(html).toContain('aria-pressed="true"');
  });

  it("shows the plan step, a receipt shortcut and expandable limits before checkout", () => {
    const html = renderToStaticMarkup(<BillingWorkspace sites={sites} plans={[plan]} initialSiteId="site-bio" />);
    expect(html).toContain('aria-label="Checkout progress"');
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toContain('href="#billing-history-title"');
    expect(html).toContain('<summary>What’s included</summary>');
    expect(html).not.toContain('Continue to secure payment');
  });

  it("renders billing expiry dates without locale-specific non-breaking spaces", () => {
    const siteWithExpiry: SiteSummary = {
      ...sites[0],
      currentPublishingExpiresAt: "2026-12-26T05:24:00.000Z",
    };
    const html = renderToStaticMarkup(
      <BillingWorkspace sites={[siteWithExpiry]} plans={[plan]} initialSiteId={siteWithExpiry.id} />,
    );
    expect(html).toContain("26 Dec 2026, 10:54 AM IST");
    expect(html).not.toMatch(/[\u00a0\u202f]/);
  });

  it("shows available publishing durations as selectable plan cards", () => {
    const html = renderToStaticMarkup(<BillingWorkspace sites={sites} plans={[plan]} initialSiteId="site-bio" />);
    expect(html).toContain("Choose how long to publish");
    expect(html).toContain("30 days");
    expect(html).toContain("₹199");
    expect(html).toContain("Publishing price");
    expect(html).toContain("Images and file storage");
    expect(html).not.toContain("Traffic");
    expect(html).not.toContain("Priority");
    expect(html).not.toContain("Standard");
    expect(html).toContain("There is no automatic first-purchase discount");
    expect(html).not.toContain("First-purchase offer");
    expect(html).not.toContain("Save ₹100");
    expect(html).toContain("One-time payment");
    const durationGrid = html.match(/<div class="billing-duration-grid"[\s\S]*?<\/div>/)?.[0];
    expect(durationGrid).toContain('class="billing-duration-choice is-selected"');
    expect(durationGrid).toContain('aria-pressed="true"');
    expect(durationGrid).not.toContain("<select");
  });

  it("shows the simple Gym Manager subscription rather than website publishing options", () => {
    const gymSite: SiteSummary = {
      id: "site-gym", publicId: "BMW-WEB-GYM", name: "Peak Fitness", slug: "peak-fitness",
      templateId: "tpl_gym_membership_manager_v1", status: "draft", updatedAt: "2026-12-20T00:00:00.000Z",
    };
    const gymPlan = {
      ...plan, templateId: "tpl_gym_membership_manager_v1", priceInr: 299,
      limits: { ...plan.limits, enquiriesMode: "whatsapp-based" as const },
    };
    const html = renderToStaticMarkup(<BillingWorkspace sites={[gymSite]} plans={[gymPlan]} initialSiteId="site-gym" />);
    expect(html).toContain("Gym Manager access");
    expect(html).toContain("Choose your subscription");
    expect(html).toContain("1 month");
    expect(html).toContain("₹299");
    expect(html).toContain("No member accounts or automatic renewals");
    expect(html).toContain("Back to Gym Manager");
    expect(html).not.toContain("Create and edit for free");
    expect(html).not.toContain("Publishing price");
    expect(html).not.toContain("Storage");
  });

  it("restores the duration selected in the billing URL", () => {
    const html = renderToStaticMarkup(<BillingWorkspace sites={sites} plans={[plan, { ...plan, durationDays: 90, priceInr: 499 }]} initialSiteId="site-bio" initialDurationDays={90} />);
    expect(html).toContain('aria-label="Publishing duration"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Back to website editor");
  });

  it("prevents another checkout while the current order is awaiting review", () => {
    const source = readFileSync("src/features/billing/billing-workspace.tsx", "utf8");
    expect(source).toContain("publicationNeedsRetry || pendingCheckout || existingPendingOrder) return;");
    expect(source).toContain("{!existingPendingOrder && !pendingCheckout ? <button");
    expect(source).toContain('Continue to secure payment');
  });

  it("finds and safely resumes every pending checkout, including the selected duration", () => {
    const source = readFileSync("src/features/billing/billing-workspace.tsx", "utf8");
    expect(source).toContain('result.error?.includes("different publishing duration")');
    expect(source).toContain('order.site_id === siteId && order.status === "pending"');
    expect(source).toContain('onClick={() => void checkExistingPendingOrder(existingPendingOrder)}');
    expect(source).toContain('verification.result.status === "paid"');
    expect(source).toContain('"Check payment status · Do not pay again"');
    expect(source).toContain('"/api/billing/orders/" + encodeURIComponent(orderId) + "/verify"');
    expect(source).toContain("verificationInFlight.current");
    expect(source).toContain('disabled={loading || checkoutActive || paymentVerifying || publicationBusy || publicationNeedsRetry || Boolean(pendingCheckout)}');
    expect(source).toContain('!Number.isSafeInteger(result.amount) || result.amount <= 0 || !Number.isSafeInteger(result.basePriceInr) || result.basePriceInr <= 0');
    expect(source).toContain('Recovering the existing order securely…');
    expect(source).toContain('Recovering it will not open payment automatically.');
    expect(source).toContain('setDurationDays(existing.duration_days)');
    expect(source).toContain('setFocusExistingOrderReview(true)');
    expect(source).toContain('scrollIntoView({ behavior: "smooth", block: "center" })');
    expect(source).toContain('ref={existingOrderReviewRef} tabIndex={-1}');
  });

  it("runs the same automatic publication flow for Gym Manager after payment", () => {
    const source = readFileSync("src/features/billing/billing-workspace.tsx", "utf8");
    const publicationStart = source.indexOf("async function publishVerifiedSite");
    const publicationEnd = source.indexOf("async function verifyPaymentOrder", publicationStart);
    const publicationFlow = source.slice(publicationStart, publicationEnd);
    expect(publicationFlow).toContain("/publication-readiness");
    expect(publicationFlow).toContain('method: "POST"');
    expect(publicationFlow).toContain("expectedDraftRevision");
    expect(publicationFlow).not.toContain("tpl_gym_membership_manager_v1");
    expect(source).toContain("Your website is live and available to visitors.");
    expect(source).toContain("Open Gym Manager");
  });

  it("uses the server publication result and avoids creating a duplicate snapshot", () => {
    const source = readFileSync("src/features/billing/billing-workspace.tsx", "utf8");
    expect(source).toContain('publicationStatus === "published" || publicationStatus === "already_published"');
    expect(source).toContain('new URL(publicPath, publicOrigin || window.location.origin)');
    expect(source).toContain("verification.result.publicationStatus");
  });

  it("runs paid-site publication recovery from both verification and the capture webhook", () => {
    const verification = readFileSync("src/app/api/billing/orders/[orderId]/verify/route.ts", "utf8");
    const webhook = readFileSync("src/app/api/billing/razorpay/webhook/route.ts", "utf8");
    expect(verification).toContain('rpc("publish_paid_site_snapshot"');
    expect(verification).toContain('publicationStatus: publicationError || !publication ? "pending" : publication.disposition');
    expect(webhook).toContain('rpc("publish_paid_site_snapshot"');
    expect(webhook).toContain("Website publication is being retried; do not pay again.");
  });

  it("keeps the durable publication RPC idempotent and service-role-only", () => {
    const migration = readFileSync("supabase/migrations/20261223062742_paid_site_auto_publication.sql", "utf8");
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("v_latest_revision IS NOT DISTINCT FROM v_site.revision");
    expect(migration).toContain("b.status = 'paid'");
    expect(migration).toContain("e.expires_at > pg_catalog.now()");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.publish_paid_site_snapshot(uuid) FROM authenticated");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.publish_paid_site_snapshot(uuid) FROM anon");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.publish_paid_site_snapshot(uuid) TO service_role");
  });

  it("explains the server-checked refund window and identifies Razorpay payment references", () => {
    const source = readFileSync("src/features/billing/billing-workspace.tsx", "utf8");
    expect(source).toContain("refund_window_eligible?: boolean");
    expect(source).toContain("Requests made within 72 hours follow the standard refund review window.");
    expect(source).toContain("Later requests may be submitted for owner discretion, but approval is not guaranteed.");
    expect(source).toContain("Razorpay payment reference");
    expect(source).not.toContain("Date.now() > refundDeadline");
  });

  it("keeps free trial history separate from paid payment records", () => {
    const source = readFileSync("src/features/billing/billing-workspace.tsx", "utf8");
    const trialRoute = readFileSync("src/app/api/billing/trials/route.ts", "utf8");
    const paymentRoute = readFileSync("src/app/api/billing/history/route.ts", "utf8");
    expect(source).toContain("Free trial history");
    expect(source).toContain("Free trial");
    expect(source).toContain("Trial active");
    expect(source).toContain("Trial expired");
    expect(source).toContain('"/api/billing/trials?limit=25&offset=0"');
    expect(source).toContain("loadMoreTrials");
    expect(trialRoute).toContain('record_type:"trial"');
    expect(trialRoute).toContain("amount_inr:0");
    expect(trialRoute).toContain("site_template_trial_redemptions");
    expect(trialRoute).toContain("get_my_site_publication_entitlements");
    expect(trialRoute).toContain("current_entitlement_status");
    expect(paymentRoute).not.toContain("site_template_trial_redemptions");
    expect(source).toContain("Current access");
  });

  it("exposes independent account history, transaction tools and verified receipts", () => {
    const source = readFileSync("src/features/billing/billing-workspace.tsx", "utf8");
    const historyApi = readFileSync("src/app/api/billing/history/route.ts", "utf8");
    const receiptRoute = readFileSync("src/app/api/billing/orders/[orderId]/receipt/route.ts", "utf8");
    const responsiveStyles = readFileSync("src/features/billing/billing-history-toolbar.module.css", "utf8");
    expect(source).toContain("loadTrialHistory");
    expect(source).toContain("loadRefundHistory");
    expect(source).toContain("Search transactions");
    expect(source).toContain("Payment status");
    expect(source).toContain("From date");
    expect(source).toContain("To date");
    expect(source).toContain("Export loaded CSV");
    expect(source).toContain("Download receipt");
    expect(source).toContain("Copy order reference");
    expect(source).toContain("billing-access-progress");
    expect(source).toContain("refundHistoryError");
    expect(source).toContain("Request exception");
    expect(source).toContain("initialOrderId");
    expect(source).toContain("rememberVerifiedPayment");
    expect(historyApi).toContain("refund_request:");
    expect(historyApi).toContain("payment_mode:");
    expect(historyApi).toContain("access_starts_at:");
    expect(receiptRoute).toContain("Payment receipt");
    expect(receiptRoute).toContain("not a GST tax invoice");
    expect(responsiveStyles).toContain("@media (max-width: 640px)");
    expect(responsiveStyles).toContain("content: attr(data-label)");
  });

  it("requires durable Billing Centre history contracts before checkout", () => {
    const migration = readFileSync("supabase/migrations/20261225183242_billing_centre_history_contract.sql", "utf8");
    const checkoutRoute = readFileSync("src/app/api/billing/orders/route.ts", "utf8");
    expect(migration).toContain("get_my_site_publication_entitlements(uuid[])");
    expect(migration).toContain("site_name_snapshot");
    expect(migration).toContain("provider_mode");
    expect(migration).toContain("billing_centre_schema_status_v1");
    expect(checkoutRoute).toContain('rpc("billing_centre_schema_status_v1")');
  });

  it("provides a dedicated retry instead of requiring a page reload when plans fail", () => {
    const html = renderToStaticMarkup(<BillingWorkspace sites={sites} plans={[]} plansError="Plans unavailable" />);
    expect(html).toContain("Retry loading plans");
    expect(html).not.toContain("window.location.reload");
  });
});
