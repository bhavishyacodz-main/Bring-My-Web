import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import CreateSiteForm from "@/features/templates/create-site-form";
import { getCustomerTemplate } from "@/server/templates/customer-catalogue";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { getCustomerPlanBenefits } from "@/features/templates/customer-plan-benefits";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ templateSlug: string }> }): Promise<Metadata> {
  const { templateSlug } = await params;
  const template = getCustomerTemplate(templateSlug);
  if (!template) return { title: "Template not found", robots: { index: false, follow: false } };
  return {
    title: template.manifest.name,
    description: template.manifest.description,
  };
}

export default async function CustomerTemplatePreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ templateSlug: string }>;
  searchParams: Promise<{ draftName?: string; draftTemplate?: string; returnTo?: string }>;
}) {
  const { templateSlug } = await params;
  const query = await searchParams;
  const template = getCustomerTemplate(templateSlug);
  if (!template) notFound();
  const candidateReturnTo = typeof query.returnTo === "string" ? query.returnTo : "";
  let returnTo = "/templates";
  try {
    const parsedReturnTo = new URL(candidateReturnTo, "https://bringmyweb.invalid");
    if (candidateReturnTo.startsWith("/") && !candidateReturnTo.startsWith("//") &&
        !candidateReturnTo.includes("\\") &&
        parsedReturnTo.origin === "https://bringmyweb.invalid" &&
        parsedReturnTo.pathname === "/templates" &&
        !/[\u0000-\u001f\u007f]/.test(candidateReturnTo)) {
      returnTo = parsedReturnTo.pathname + parsedReturnTo.search + parsedReturnTo.hash;
    }
  } catch {
    // Keep the safe gallery fallback.
  }
  let plans: Awaited<ReturnType<typeof listPublicCommercialPlans>> = [];
  let plansUnavailable = false;
  try {
    plans = await listPublicCommercialPlans();
  } catch {
    plansUnavailable = true;
  }
  const startingPlan = plans
    .filter((plan) => plan.templateId === template.manifest.id)
    .sort((a, b) => a.priceInr - b.priceInr)[0] ?? null;
  const planBenefits = startingPlan ? getCustomerPlanBenefits(startingPlan, template.manifest.category) : [];
  const startingPlanDuration = startingPlan
    ? template.manifest.id === "tpl_gym_membership_manager_v1"
      ? ({ 30: "1 month", 90: "3 months", 180: "6 months" } as Record<number, string>)[startingPlan.durationDays] ?? startingPlan.durationDays + " days"
      : startingPlan.durationDays === 365 ? "1 year" : startingPlan.durationDays + " days"
    : "";

  return (
    <div className="workspace-shell workspace-shell-light customer-workspace-shell">
      <WorkspaceNavigation active="templates" />
      <div className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light"><span>Workspace <span aria-hidden="true">/</span> Template Gallery <span aria-hidden="true">/</span> Preview</span></header>
        <main className="customer-template-detail-shell">
      <Link className="template-preview-back" href={returnTo}>← All templates</Link>
      <header className="customer-template-detail-heading">
        <p className="template-dev-meta">{template.manifest.category === "education" ? "Education" : "Business"} website</p>
        <h1>{template.manifest.name}</h1>
        <p>{template.manifest.description}</p>
        <div className="customer-template-use-cases">
          {template.manifest.useCases.map((item) => <span key={item}>{item}</span>)}
        </div>
      </header>
      <TemplatePreviewFrame templateId={template.manifest.id} document={template.defaultDocument} />
      <section className="customer-template-create" aria-labelledby="create-site-title">
        <h2 id="create-site-title">Make this template yours</h2>
        <p>Start with a private, editable website draft. {template.manifest.id === "tpl_gym_membership_manager_v1" ? "Gym Manager access starts at " : "Publishing is optional and starts at "}{startingPlan ? "₹" + startingPlan.priceInr.toLocaleString("en-IN") + " for " + startingPlanDuration : plansUnavailable ? "unavailable while publishing plans are being checked" : "not currently available"}.</p>
        {startingPlan && planBenefits.length ? (
          <div className="customer-template-plan-summary">
            <h3>Included in the starting plan</h3>
            <ul>{planBenefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
          </div>
        ) : null}
        <CreateSiteForm templateId={template.manifest.id} templateName={template.manifest.name} nextPath={returnTo} initialName={query.draftTemplate === template.manifest.id && typeof query.draftName === "string" ? query.draftName.slice(0, 80) : undefined} />
      </section>
      <p className="customer-catalogue-note">This is a read-only preview. Choosing this template creates a private, editable website draft in your workspace.</p>
        </main>
      </div>
    </div>
  );
}
