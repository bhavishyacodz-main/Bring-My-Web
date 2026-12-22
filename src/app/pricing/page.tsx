import type { Metadata } from "next";
import Link from "next/link";
import { listPublicCommercialPlans, type PublicCommercialPlan } from "@/server/billing/list-commercial-plans";
import { listCustomerTemplates } from "@/server/templates/customer-catalogue";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Pricing | BringMyWeb",
  description: "Transparent publishing plans for BioStudio, My SkillBridge and RentAnything.",
};
export const dynamic = "force-dynamic";

const firstPurchaseOffers: Record<string, number> = {
  tpl_biostudio_v1: 99,
  tpl_skillbridge_education_v1: 199,
  tpl_rentanything_auto_v1: 399,
};

const templates = listCustomerTemplates().map((template) => ({
  id: template.id,
  name: template.name,
  audience: template.useCases.slice(0, 2).join(", "),
  description: template.description,
}));

function includedFeatures(templateId: string, plan: PublicCommercialPlan): string[] {
  const { limits } = plan;
  const features = [`${limits.storageMb} MB website storage`];
  if (templateId === "tpl_biostudio_v1") {
    features.push(`${limits.productsOrServices ?? "—"} products or services`);
  } else if (templateId === "tpl_skillbridge_education_v1") {
    features.push(`${limits.courses ?? "—"} courses`, `${limits.faculty ?? "—"} faculty profiles`);
  } else if (templateId === "tpl_rentanything_auto_v1") {
    features.push(`${limits.vehicles ?? "—"} vehicles`, `${limits.drivers ?? "—"} driver profiles`);
    if (limits.bookingRequestsPer30Days !== null) {
      features.push(`${limits.bookingRequestsPer30Days} booking requests per 30 days`);
    }
  }
  if (limits.enquiriesMode === "whatsapp-based") {
    features.push("WhatsApp-based enquiries");
  } else if (limits.enquiriesPer30Days !== null) {
    features.push(`${limits.enquiriesPer30Days} enquiries per 30 days`);
  }
  features.push(plan.support === "priority" ? "Priority support" : "Standard support");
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
  return <><main className="public-pricing-page">
    <header className="public-pricing-header">
      <Link href="/" className="public-pricing-brand">BringMyWeb</Link>
      <nav aria-label="Main navigation">{signedIn ? <Link href="/dashboard">My workspace</Link> : <><Link href="/login">Log in</Link><Link href="/signup">Create account</Link></>}</nav>
    </header>
    <section className="public-pricing-intro">
      <p className="sites-eyebrow">CREATE FREE · EDIT FREE · PUBLISH WHEN READY</p>
      <h1>Your website starts free. Publishing is your choice.</h1>
      <p>Create your website, edit every detail and preview it on different devices without paying. Choose a publishing plan only when you want your website to go live.</p>
      <p className="public-pricing-offer-note">A first-purchase offer is available on the first qualifying 30-day plan per account. Eligibility is checked securely before payment; the final confirmed amount is shown before Razorpay opens. Offers do not renew automatically.</p>
      <p>Free accounts can keep up to six drafts with 50 MB total draft storage. An owner-approved 24-hour publishing trial is available once per customer account.</p>
    </section>
    {plans.length ? <section className="public-pricing-grid">
      {templates.filter((template) => plans.some((plan) => plan.templateId === template.id)).map((template) => {
        const templatePlans = plans.filter((plan) => plan.templateId === template.id);
        return <article className="public-pricing-card" key={template.id}>
          <p className="sites-eyebrow">{template.audience}</p>
          <h2>{template.name}</h2>
          <p>{template.description}</p>
          <table>
            <thead><tr><th>Publishing access</th><th>One-time price</th><th>Average per day</th></tr></thead>
            <tbody>
              {templatePlans.map((plan) => <tr key={plan.durationDays}>
                <td>{plan.durationDays === 365 ? "1 year" : plan.durationDays + " days"}</td>
                <td>{plan.durationDays === 30 && firstPurchaseOffers[template.id] && firstPurchaseOffers[template.id] < plan.priceInr ? <><strong>₹{firstPurchaseOffers[template.id].toLocaleString("en-IN")}</strong>{" "}<del>₹{plan.priceInr.toLocaleString("en-IN")}</del><small className="public-pricing-offer">First-purchase offer · Save ₹{(plan.priceInr - firstPurchaseOffers[template.id]).toLocaleString("en-IN")}</small></> : <>₹{plan.priceInr.toLocaleString("en-IN")}</>}</td>
                <td>₹{((plan.durationDays === 30 && firstPurchaseOffers[template.id] && firstPurchaseOffers[template.id] < plan.priceInr ? firstPurchaseOffers[template.id] : plan.priceInr) / plan.durationDays).toFixed(2)}</td>
              </tr>)}
            </tbody>
          </table>
          <h3>What each plan includes</h3>
          {templatePlans.map((plan) => <section className="public-pricing-plan-features" key={plan.durationDays}>
            <h4>{plan.durationDays}-day plan</h4>
            <ul>{includedFeatures(template.id, plan).map((feature) => <li key={feature}>{feature}</li>)}</ul>
          </section>)}
          {(() => { const matchingSite = Boolean(siteId && selectedTemplate === template.id); const nextPath = matchingSite ? "/dashboard/billing?site=" + encodeURIComponent(siteId) + "&duration=" + durationDays : "/templates?draftTemplate=" + encodeURIComponent(template.id); const href = signedIn ? (matchingSite ? nextPath : nextPath) : "/signup?next=" + encodeURIComponent(nextPath); const label = matchingSite ? (signedIn ? "Choose this publishing plan" : "Sign in to continue with this website") : (signedIn ? "Create with this template" : "Create a website"); return <Link className="sites-primary-button" href={href}>{label}</Link>; })()}
        </article>;
      })}
    </section> : <p className="billing-notice" role="status">Pricing is temporarily unavailable. Please try again later.</p>}
    <section className="public-pricing-terms">
      <h2>Clear terms, no surprises</h2>
      <ul>
        <li>Creating, editing and previewing a draft is free.</li>
        <li>Publishing access is time-limited to the plan you purchase.</li>
        <li>Plans do not renew automatically. You choose whether and when to renew.</li>
        <li>When publishing access expires, your saved website data is retained; public publishing is suspended until access is renewed.</li>
        <li>Traffic allowances and traffic add-ons are not included in these Version 1.0 plan promises.</li>
      </ul>
      <p>Review the applicable terms and refund policy before purchasing. Verified support contact details will be published here before paid checkout is enabled. Payments are one-time; no automatic renewal is enabled.</p>
    </section>
  </main></>;
}
