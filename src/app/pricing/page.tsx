import type { Metadata } from "next";
import Link from "next/link";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";

export const metadata: Metadata = {
  title: "Pricing | BringMyWeb",
  description: "Publishing plans for BioStudio, My SkillBridge and RentAnything.",
};
export const dynamic = "force-dynamic";

const templates = [
  { id: "tpl_biostudio_v1", name: "BioStudio", audience: "Creators, freelancers and small businesses", description: "Personal and business websites with products and services." },
  { id: "tpl_skillbridge_education_v1", name: "My SkillBridge", audience: "Teachers, coaching centres and institutes", description: "Course promotion, faculty profiles and enquiry management." },
  { id: "tpl_rentanything_auto_v1", name: "RentAnything", audience: "Vehicle rental businesses", description: "Fleet management, booking requests and vehicle return records." },
];

export default async function PricingPage() {
  const plans = await listPublicCommercialPlans().catch(() => []);
  return <main className="public-pricing-page">
    <header className="public-pricing-header">
      <Link href="/" className="public-pricing-brand">BringMyWeb</Link>
      <nav aria-label="Main navigation"><Link href="/login">Log in</Link><Link href="/signup">Create account</Link></nav>
    </header>
    <section className="public-pricing-intro">
      <p className="sites-eyebrow">SIMPLE PUBLISHING PLANS</p>
      <h1>Choose the right plan for your website</h1>
      <p>Create, edit and preview for free. Pay only when you are ready to publish.</p>
      <p>Free accounts can keep up to three drafts with 50 MB total draft storage. An owner-approved live trial is available once per customer account.</p>
    </section>
    {plans.length ? <section className="public-pricing-grid">
      {templates.filter((template) => plans.some((plan) => plan.templateId === template.id)).map((template) => {
        const templatePlans = plans.filter((plan) => plan.templateId === template.id);
        return <article className="public-pricing-card" key={template.id}>
          <p className="sites-eyebrow">{template.audience}</p>
          <h2>{template.name}</h2>
          <p>{template.description}</p>
          <table><thead><tr><th>Duration</th><th>Price</th></tr></thead><tbody>
            {templatePlans.map((plan) => <tr key={plan.durationDays}><td>{plan.durationDays} days</td><td>₹{plan.priceInr.toLocaleString("en-IN")}</td></tr>)}
          </tbody></table>
          <p className="public-pricing-limits">
            {templatePlans[0]?.limits.storageMb} MB storage · {templatePlans[0]?.limits.trafficGbPer30Days} GB traffic per 30 days
          </p>
          <Link className="sites-primary-button" href="/signup">Create a website</Link>
        </article>;
      })}
    </section> : <p className="billing-notice" role="status">Pricing is temporarily unavailable. Please try again later.</p>}
  </main>;
}
