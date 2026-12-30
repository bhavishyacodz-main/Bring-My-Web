"use client";
import { designFor } from "@/features/templates/instant/model";

import Link from "next/link";
import { useState } from "react";
import type { PublicCommercialPlan } from "@/server/billing/list-commercial-plans";

type TemplateCard = {
  id: string;
  name: string;
  audience: string;
  description: string;
};

function durationLabel(templateId: string, days: number) {
  if (templateId === "tpl_gym_membership_manager_v1") {
    const months: Record<number, number> = { 30: 1, 90: 3, 180: 6 };
    const count = months[days];
    return count ? `${count} ${count === 1 ? "month" : "months"} (${days} days)` : `${days} days`;
  }
  return days === 365 ? "365 days (1 year)" : `${days} days`;
}

function money(value: number) {
  return "₹" + value.toLocaleString("en-IN");
}

function dailyPrice(priceInr: number, durationDays: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(priceInr / durationDays);
}

function templateFeatures(templateId: string, plan: PublicCommercialPlan): string[] {
  const { limits } = plan;
  const features: string[] = [
    `${limits.storageMb} MB website storage`,
  ];

  if (templateId === "tpl_biostudio_v1") {
    if (limits.productsOrServices !== null) features.push(`Up to ${limits.productsOrServices} products or services`);
    if (limits.enquiriesMode === "whatsapp-based") features.push("Customers can contact you through WhatsApp");
    if (limits.enquiriesPer30Days !== null) features.push(`${limits.enquiriesPer30Days} enquiries per 30 days`);
  } else if (templateId === "tpl_gym_membership_manager_v1") {
    features.push(
      "Gym owner website and management dashboard",
      "QR-based member registration",
      "Membership and renewal management",
      "Manual payment records",
      "WhatsApp communication tools; messages are sent by the gym owner",
    );
  } else if (templateId === "tpl_skillbridge_education_v1") {
    if (limits.courses !== null) features.push(`Up to ${limits.courses} courses`);
    if (limits.faculty !== null) features.push(`Up to ${limits.faculty} faculty profiles`);
    if (limits.enquiriesPer30Days !== null) features.push(`${limits.enquiriesPer30Days} ${limits.enquiriesMode === "limited" || limits.enquiriesMode === "in-app" ? "in-app " : ""}enquiries per 30 days`);
    if (limits.enquiriesMode === "whatsapp-based") features.push("WhatsApp-based enquiries");
  } else {
    if (limits.vehicles !== null) features.push(`Up to ${limits.vehicles} vehicles`);
    if (limits.drivers !== null) features.push(`Up to ${limits.drivers} drivers`);
    if (limits.bookingRequestsPer30Days !== null) features.push(`${limits.bookingRequestsPer30Days} booking requests per 30 days`);
  }
  const d=designFor(templateId);
  if(d) features.push(d.trial?"24-hour trial for eligible accounts":"Free preview · Paid publishing only",d.inbox?"100 responses per 30 days":"Shareable link");
  return features;
}

function PricingCard({
  template,
  plans,
  siteId,
  selectedTemplate,
  signedIn,
  initialDurationDays,
  initialDurationTemplate,
}: {
  template: TemplateCard;
  plans: PublicCommercialPlan[];
  siteId: string;
  selectedTemplate: string;
  signedIn: boolean;
  initialDurationDays: number;
  initialDurationTemplate: string;
}) {
  const defaultPlan = plans.find((plan) => plan.durationDays === 30) ?? plans[0];
  const [durationDays, setDurationDays] = useState(() => initialDurationTemplate === template.id && plans.some((plan) => plan.durationDays === initialDurationDays) ? initialDurationDays : defaultPlan?.durationDays ?? 0);
  const selectedPlan = plans.find((plan) => plan.durationDays === durationDays) ?? defaultPlan;
  const matchingSite = Boolean(siteId && selectedTemplate === template.id);
  const hasUnverifiedSiteContext = Boolean(siteId && !selectedTemplate);
  const editorPath = "/dashboard/sites/" + encodeURIComponent(siteId) + "/edit";
  const planPath = "/dashboard/billing?site=" + encodeURIComponent(siteId) + "&duration=" + selectedPlan?.durationDays + "&returnTo=" + encodeURIComponent(editorPath);
  const nextPath = hasUnverifiedSiteContext ? "/dashboard" : matchingSite ? editorPath : "/templates?draftTemplate=" + encodeURIComponent(template.id) + (selectedPlan ? "&duration=" + selectedPlan.durationDays : "");
  const href = signedIn ? nextPath : "/login?next=" + encodeURIComponent(nextPath);
  const paidPlanHref = signedIn ? planPath : "/login?next=" + encodeURIComponent(planPath);

  return (
    <article className="public-pricing-card" key={template.id}>
      <p className="sites-eyebrow">{template.audience}</p>
      <h2>{template.name}</h2>
      <p>{template.description}</p>
      {!selectedPlan ? (
        <div className="billing-notice" role="status">
          <strong>Plans temporarily unavailable</strong>
          <p>We cannot show a verified price for this template right now. Your saved website and free editing are not affected.</p>
        </div>
      ) : (
        <>
          <div className="public-pricing-duration-form">
            <label htmlFor={`pricing-duration-${template.id}`}>Choose publishing duration</label>
            <select
              id={`pricing-duration-${template.id}`}
              name="duration"
              value={String(selectedPlan.durationDays)}
              onChange={(event) => setDurationDays(Number(event.target.value))}
            >
              {plans.map((plan) => (
                <option key={plan.durationDays} value={plan.durationDays}>
                  {durationLabel(template.id, plan.durationDays)} · {money(plan.priceInr)}
                </option>
              ))}
            </select>
          </div>
          <div className="public-pricing-selected-price" aria-live="polite">
            <span>One-time payment · No automatic renewal</span>
            <strong>{money(selectedPlan.priceInr)}</strong>
            <small>{durationLabel(template.id, selectedPlan.durationDays)} · {dailyPrice(selectedPlan.priceInr, selectedPlan.durationDays)} per day</small>
          </div>
          <h3>Everything included</h3>
          <ul className="public-pricing-feature-list">
            {templateFeatures(template.id, selectedPlan).map((feature) => <li key={feature}>{feature}</li>)}
          </ul>
          {matchingSite ? <p><Link href={paidPlanHref}>Review paid publishing plans</Link></p> : null}
        </>
      )}
      <Link className="sites-primary-button" href={href}>
        {hasUnverifiedSiteContext ? "Return to My Sites" : matchingSite ? "Return to editor · Check free trial" : "Create a free website"}
      </Link>
    </article>
  );
}

export default function PublicPricingCards({
  templates,
  plans,
  siteId,
  selectedTemplate,
  signedIn,
  initialDurationDays = 30,
  initialDurationTemplate = "",
}: {
  templates: TemplateCard[];
  plans: PublicCommercialPlan[];
  siteId: string;
  selectedTemplate: string;
  signedIn: boolean;
  initialDurationDays?: number;
  initialDurationTemplate?: string;
}) {
  return (
    <section className="public-pricing-grid" aria-label="Publishing plans">
      {templates.map((template) => (
        <PricingCard
          key={template.id + ":" + (initialDurationTemplate === template.id ? initialDurationDays : "default")}
          template={template}
          plans={plans.filter((plan) => plan.templateId === template.id)}
          siteId={siteId}
          selectedTemplate={selectedTemplate}
          signedIn={signedIn}
          initialDurationDays={initialDurationDays}
          initialDurationTemplate={initialDurationTemplate}
        />
      ))}
    </section>
  );
}
