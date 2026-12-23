import type { Metadata } from "next";
import Link from "next/link";
import { listPublicCommercialPlans, type PublicCommercialPlan } from "@/server/billing/list-commercial-plans";
import { listCustomerTemplates } from "@/server/templates/customer-catalogue";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Publishing plans | BringMyWeb",
  description: "Compare one-time publishing prices and features for BioStudio, SkillBridge, Gym Manager and other websites.",
};
export const dynamic = "force-dynamic";

const templates = listCustomerTemplates().map((template) => ({
  id: template.id,
  name: template.name,
  audience: template.useCases.slice(0, 2).join(", "),
  description: template.description,
}));

const SHARED_FEATURES = [
  "A public website with a shareable link while publishing access is active",
  "Managed website hosting and HTTPS-secured access",
  "Create, edit and preview your website for free before publishing",
  "Edit and republish updates without another publishing charge during active access",
  "Layouts designed for mobile phones, tablets and desktop screens",
  "Custom colours, branding, social links and contact details",
  "Your saved website data is retained after expiry; public publishing pauses until renewal",
];

function planDurationLabel(templateId: string, durationDays: number): string {
  if (templateId === "tpl_gym_membership_manager_v1") {
    const months: Record<number, number> = { 30: 1, 90: 3, 180: 6 };
    const monthCount = months[durationDays];
    return monthCount ? monthCount + (monthCount === 1 ? " month" : " months") : durationDays + " days";
  }
  return durationDays === 365 ? "1 year" : durationDays + " days";
}

function includedFeatures(templateId: string, plan: PublicCommercialPlan): string[] {
  const { limits } = plan;
  const features = [...SHARED_FEATURES, `${limits.storageMb} MB website storage`];

  if (templateId === "tpl_biostudio_v1") {
    features.push(`Up to ${limits.productsOrServices ?? "—"} products or services`);
    features.push("WhatsApp-based customer enquiries");
  } else if (templateId === "tpl_gym_membership_manager_v1") {
    features.push("Gym member registration and enquiry management");
    features.push("Membership plans, renewals and manual payment records");
    features.push("WhatsApp reminder logging (messages are sent by the gym owner)");
  } else if (templateId === "tpl_skillbridge_education_v1") {
    features.push(`Up to ${limits.courses ?? "—"} courses`);
    features.push(`Up to ${limits.faculty ?? "—"} faculty profiles`);
    if (limits.enquiriesPer30Days !== null) {
      features.push(`${limits.enquiriesPer30Days} in-app enquiries per 30 days`);
    }
  }

  // Support tiers are configured in the catalogue, but no verified customer
  // contact channel is published yet. Do not sell an unserviceable promise.
  return features;
}

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ site?: string | string[]; template?: string | string[]; duration?: string | string[] }> }) {
  const params = await searchParams;
  const siteParam = typeof params.site === "string" ? params.site : "";
  const siteId = /^[0-9a-f-]{36}$/i.test(siteParam) ? siteParam : "";
  const selectedTemplate = typeof params.template === "string" ? params.template : "";
  const requestedDuration = typeof params.duration === "string" ? Number(params.duration) : 30;
  const durationDays = [7, 30, 90, 180, 365].includes(requestedDuration) ? requestedDuration : 30;

  const [plans, auth] = await Promise.all([
    listPublicCommercialPlans().catch(() => []),
    createClient().then((supabase) => supabase.auth.getUser()).catch(() => ({ data: { user: null }, error: null })),
  ]);
  const signedIn = Boolean(auth.data.user);

  return (
    <main className="public-pricing-page">
      <header className="public-pricing-header">
        <Link href="/" className="public-pricing-brand">BringMyWeb</Link>
        <nav aria-label="Main navigation">
          {signedIn ? <Link href="/dashboard">My workspace</Link> : <><Link href="/login">Log in</Link><Link href="/signup">Create account</Link></>}
        </nav>
      </header>

      <section className="public-pricing-intro">
        <p className="sites-eyebrow">CREATE FREE · EDIT FREE · PUBLISH WHEN READY</p>
        <h1>Your website starts free. Pay once to publish.</h1>
        <p>Create your website, customize it and preview it on different devices without paying. When it is ready, choose how long you want it published. Every duration includes the same template features and resource limits.</p>
        <p className="public-pricing-free-note"><strong>Start free:</strong> create one website per available template. Editing, customization and preview are free. Each eligible template includes one 24-hour free publishing trial, activated on first publication. The offer is per template and account, and must be used before the first paid or complimentary publication. Free accounts can keep up to six website drafts with 50 MB of shared draft storage.</p>
      </section>

      {plans.length ? (
        <section className="public-pricing-grid" aria-label="Publishing plans">
          {templates.filter((template) => plans.some((plan) => plan.templateId === template.id)).map((template) => {
            const templatePlans = plans.filter((plan) => plan.templateId === template.id);
            const selectedPlan = templatePlans.find((plan) => plan.durationDays === durationDays) ?? templatePlans[0];
            if (!selectedPlan) return null;

            const matchingSite = Boolean(siteId && selectedTemplate === template.id);
            const nextPath = matchingSite
              ? "/dashboard/billing?site=" + encodeURIComponent(siteId) + "&duration=" + selectedPlan.durationDays
              : "/templates?draftTemplate=" + encodeURIComponent(template.id);
            const href = signedIn ? nextPath : "/signup?next=" + encodeURIComponent(nextPath);
            const label = matchingSite
              ? (signedIn ? "Continue to checkout" : "Sign in to continue")
              : (signedIn ? "Create with this template" : "Create a free website");

            return (
              <article className="public-pricing-card" key={template.id}>
                <p className="sites-eyebrow">{template.audience}</p>
                <h2>{template.name}</h2>
                <p>{template.description}</p>

                <form action="/pricing" method="get" className="public-pricing-duration-form">
                  {siteId ? <input type="hidden" name="site" value={siteId} /> : null}
                  <input type="hidden" name="template" value={template.id} />
                  <label htmlFor={`pricing-duration-${template.id}`}>{template.id === "tpl_gym_membership_manager_v1" ? "Choose subscription duration" : "Choose publishing duration"}</label>
                  <select id={`pricing-duration-${template.id}`} name="duration" defaultValue={String(selectedPlan.durationDays)}>
                    {templatePlans.map((plan) => (
                      <option key={plan.durationDays} value={plan.durationDays}>
                        {planDurationLabel(template.id, plan.durationDays)} · ₹{plan.priceInr.toLocaleString("en-IN")}
                      </option>
                    ))}
                  </select>
                  <button type="submit">Update price</button>
                </form>

                <div className="public-pricing-selected-price" aria-live="polite">
                  <span>One-time payment</span>
                  <strong>₹{selectedPlan.priceInr.toLocaleString("en-IN")}</strong>
                  <small>{template.id === "tpl_gym_membership_manager_v1" ? planDurationLabel(template.id, selectedPlan.durationDays) + " of Gym Manager access" : "₹" + (selectedPlan.priceInr / selectedPlan.durationDays).toFixed(2) + " per day · " + planDurationLabel(template.id, selectedPlan.durationDays) + " of publishing"}</small>
                </div>

                <h3>Everything included</h3>
                <ul className="public-pricing-feature-list">
                  {includedFeatures(template.id, selectedPlan).map((feature) => <li key={feature}>{feature}</li>)}
                </ul>

                <Link className="sites-primary-button" href={href}>{matchingSite ? `${label} · ₹${selectedPlan.priceInr.toLocaleString("en-IN")}` : label}</Link>
                <p className="public-pricing-no-renewal">No automatic renewal. You decide whether to renew.</p>
              </article>
            );
          })}
        </section>
      ) : (
        <p className="billing-notice" role="status">Pricing is temporarily unavailable. Please try again later.</p>
      )}

      <section className="public-pricing-terms">
        <h2>Clear terms, no surprises</h2>
        <ul>
          <li>All listed prices are the standard catalogue prices. Any individually issued offer is shown and confirmed separately before payment.</li>
          <li>One-time payment only; plans do not renew automatically.</li>
          <li>Hosting and HTTPS are included while publishing access is active.</li>
          <li>When access expires, public publishing is suspended. Your saved website data remains available in your account.</li>
          <li>Traffic allowances and custom domains are not included in these launch plans.</li>
          <li>A verified support contact channel will be published before live payments are enabled. No 24/7 availability or response-time guarantee is promised.</li>
        </ul>
        <p>Refund requests may be submitted within three days of successful payment. Every request is reviewed by BringMyWeb; submitting a request does not guarantee approval. Approved refunds are processed manually, and publishing access ends only after the refund is recorded as completed. After signing in, you can request and track refunds in <Link href="/login?next=%2Fdashboard%2Fbilling">Billing &amp; Plans</Link>. Your final amount is calculated from the current plan and any valid, separately issued offer, and is shown before Razorpay checkout opens.</p>
      </section>
    </main>
  );
}
