import "@/features/billing/commerce.css";
import { ThemeControl } from "@/features/theme/theme-control";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { listPublicCommercialPlans, listCommercialPlansForSites } from "@/server/billing/list-commercial-plans";
import { listCustomerTemplates } from "@/server/templates/customer-catalogue";
import { createClient } from "@/lib/supabase/server";
import { listSitesForUser } from "@/server/sites/list-sites";
import PublicPricingCards from "@/features/billing/public-pricing-cards";

const templates = listCustomerTemplates().map((template) => ({
  id: template.id,
  name: template.name,
  audience: template.useCases.join(" · "),
  description: template.description,
}));

export const metadata: Metadata = {
  title: "Publishing plans",
  description: templates.length
    ? "Compare publishing durations, prices and included features for " + templates.map((template) => template.name).join(", ") + "."
    : "Compare BringMyWeb publishing plans and included features.",
};
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ site?: string | string[]; template?: string | string[]; duration?: string | string[] }> }) {
  const params = await searchParams;
  const siteParam = typeof params.site === "string" ? params.site : "";
  const siteId = UUID_PATTERN.test(siteParam) ? siteParam.toLowerCase() : "";
  const requestedTemplate = typeof params.template === "string" ? params.template : "";
  const selectedTemplate = templates.some((template) => template.id === requestedTemplate) ? requestedTemplate : "";
  const requestedDuration = typeof params.duration === "string" && /^\d+$/.test(params.duration)
    ? Number(params.duration)
    : null;

  const [plansResult, authResult] = await Promise.allSettled([
    listPublicCommercialPlans(),
    createClient().then((supabase) => supabase.auth.getUser()),
  ]);
  const plans = plansResult.status === "fulfilled" ? plansResult.value.filter(plan => templates.some(template => template.id === plan.templateId)) : [];
  const initialDurationDays = requestedDuration !== null &&
    Number.isSafeInteger(requestedDuration) &&
    requestedDuration > 0 &&
    requestedDuration <= 3650 &&
    selectedTemplate &&
    plans.some((plan) => plan.templateId === selectedTemplate && plan.durationDays === requestedDuration)
      ? requestedDuration
      : 30;
  const retryParams = new URLSearchParams();
  if (siteId) retryParams.set("site", siteId);
  if (selectedTemplate) retryParams.set("template", selectedTemplate);
  if (requestedDuration !== null && initialDurationDays === requestedDuration) retryParams.set("duration", String(requestedDuration));
  const retryHref = retryParams.size ? "/pricing?" + retryParams.toString() : "/pricing";
  const authenticatedUser = authResult.status === "fulfilled" && !authResult.value.error
    ? authResult.value.data.user
    : null;
  const signedIn = Boolean(authenticatedUser);
  const authUnavailable = authResult.status === "rejected" ||
    (authResult.value.error != null && authResult.value.error.name !== "AuthSessionMissingError");
  // A URL template parameter is a display preference, not proof that a site
  // belongs to the current customer. Resolve existing-site actions from the
  // authenticated owner's server-side site list.
  const ownedSite = authenticatedUser && siteId
    ? (await listSitesForUser(authenticatedUser.id).catch(() => [])).find((site) => site.id === siteId)
    : undefined;
  if (ownedSite) {
    const sitePlans = await listCommercialPlansForSites([ownedSite], plans).catch(() => null);
    if (!sitePlans || sitePlans.some(p => p.siteId === ownedSite.id)) redirect("/dashboard/billing?site=" + ownedSite.id);
  }
  const siteTemplate = siteId
    ? (ownedSite && templates.some((template) => template.id === ownedSite.templateId) ? ownedSite.templateId : "")
    : selectedTemplate;

  return (
    <main className="public-pricing-page">
      <ThemeControl />
      <header className="public-pricing-header">
        <Link href="/" className="public-pricing-brand">BringMyWeb</Link>
        <nav aria-label="Main navigation">
          {signedIn ? <Link href="/dashboard">My workspace</Link> : <Link href="/login">Log in</Link>}
        </nav>
      </header>

      <section className="public-pricing-intro">
        <p className="sites-eyebrow">CREATE FREE · EDIT FREE · PUBLISH WHEN READY</p>
        <h1>Your website starts free. Publish when you are ready.</h1>
        <p>Create, customize and preview your website without paying. When it is ready, choose the publishing period that suits you. The displayed amount, duration and review link update together when you change a plan.</p>
        <div className="public-pricing-free-note">
          <strong>Start free</strong>
          <p>Website creation, editing and preview are free. Birthday, invitations, registration and biodata require payment to share. Eligible accounts can try other templates for 24 hours. No payment method is required, and the trial begins only after successful publication. It does not renew or charge automatically.</p>
          <p>Free accounts can keep up to six website drafts with 50 MB of shared draft storage.</p>
        </div>
      </section>

      {authUnavailable ? <p className="billing-notice" role="status">Your sign-in status could not be checked. You can still compare plans; sign in will be checked again when you continue.</p> : null}
      {plansResult.status === "rejected" ? (
        <>
        <section className="billing-notice" role="alert">
          <strong>Pricing could not be loaded.</strong>
          <p>We could not retrieve the current catalogue, so we are not displaying estimated or outdated prices. Please retry.</p>
          <Link href={retryHref} className="sites-secondary-button">Retry pricing</Link>
        </section>
        <PublicPricingCards templates={templates} plans={[]} siteId={siteId} selectedTemplate={siteTemplate} signedIn={signedIn} initialDurationDays={initialDurationDays} initialDurationTemplate={selectedTemplate} />
        </>
      ) : plans.length === 0 ? (
        <>
          <p className="billing-notice" role="status">No publishing plans are currently available. Free website editing remains available.</p>
          <PublicPricingCards templates={templates} plans={plans} siteId={siteId} selectedTemplate={siteTemplate} signedIn={signedIn} initialDurationDays={initialDurationDays} initialDurationTemplate={selectedTemplate} />
        </>
      ) : (
        <>
          <section className="public-pricing-shared" aria-labelledby="pricing-shared-title">
            <h2 id="pricing-shared-title">Included with every active publishing plan</h2>
            <ul>
              <li>A public website with a shareable BringMyWeb link while access is active.</li>
              <li>Managed hosting and HTTPS while publishing access is active.</li>
              <li>Free website editing, customization and preview.</li>
              <li>Free republishing of saved changes during active access.</li>
              <li>Saved website data remains in your account after expiry; public access pauses until publishing access is restored.</li>
            </ul>
          </section>
          <PublicPricingCards templates={templates} plans={plans} siteId={siteId} selectedTemplate={siteTemplate} signedIn={signedIn} initialDurationDays={initialDurationDays} initialDurationTemplate={selectedTemplate} />
        </>
      )}

      <section className="public-pricing-terms">
        <h2>Clear terms, no surprises</h2>
        <h3>Storage and website limits</h3>
        <p>Each plan displays its actual template-specific storage and feature limits. Images and files uploaded for your website count toward its storage allowance. Free draft storage is separate and shared across your drafts.</p>
        <h3>Publishing access</h3>
        <p>Plans are one-time purchases for the displayed fixed-day period. They do not renew automatically. Editing remains free after publishing access expires, but the public website pauses until eligible access is restored. A shareable BringMyWeb link is included; custom domains are not included in these launch plans.</p>
        <h3>Traffic and availability</h3>
        <p>No traffic allowance is published in this plan comparison. We do not promise unlimited traffic or guaranteed uptime. Check the applicable usage terms before relying on the service for high-volume traffic.</p>
        <h3>Support</h3>
        <p>For account and payment history, open Billing &amp; Plans after signing in. Support availability and response times are not guaranteed through this page.</p>
        <h3>Taxes and final amount</h3>
        <p>The order review shows the amount that will be sent to Razorpay. Any applicable tax or fee must be made clear before you authorize payment. Do not proceed if the final total is unclear or differs from the amount you expect.</p>
        <h3>Refunds</h3>
        <p>Refund requests can be submitted through Billing &amp; Plans after signing in. The standard request window is 72 hours after successful payment; later requests may be submitted for owner discretion. Each request is reviewed; submitting a request does not guarantee approval. Approved refunds are processed manually, and publishing access is adjusted only after the refund is recorded as completed. The applicable request window and any exception are shown in the refund workflow.</p>
        <h3>Frequently asked questions</h3>
        <details><summary>Do I have to pay to create or edit a website?</summary><p>No. Website creation, editing and preview are free. Payment is required only when purchasing publishing access, unless your website has eligible trial or complimentary access.</p></details>
        <details><summary>When does the free trial start?</summary><p>For an eligible account and template, the 24-hour period starts after the first successful publication. A failed publication must not consume the trial.</p></details>
        <details><summary>Will I be charged automatically?</summary><p>No. Plans are one-time purchases and do not renew automatically.</p></details>
        <details><summary>What happens when publishing access expires?</summary><p>Your saved website and draft remain available for editing. Public access pauses until publishing access is restored.</p></details>
        <details><summary>Can I republish changes during active access?</summary><p>Yes. Republish saved changes without another publishing charge while eligible access remains active.</p></details>
        <p>For account and payment history, open <Link href={signedIn ? "/dashboard/billing" : "/login?next=%2Fdashboard%2Fbilling"}>Billing &amp; Plans</Link>.</p>
      </section>
    </main>
  );
}
