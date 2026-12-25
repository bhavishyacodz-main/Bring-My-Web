import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import CreateSiteDialog from "@/features/templates/create-site-dialog";
import { canCreateTemplate, listAvailableTemplateVersions } from "@/server/templates/customer-template-availability";
import { getCustomerTemplate } from "@/server/templates/customer-catalogue";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { getCustomerPlanBenefits } from "@/features/templates/customer-plan-benefits";
import { createClient } from "@/lib/supabase/server";
import { listSitesForUser } from "@/server/sites/list-sites";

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
  const templateVersions = await listAvailableTemplateVersions();
  let signedIn = false;
  let accountScope = "";
  let existingSites: Awaited<ReturnType<typeof listSitesForUser>> = [];
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      signedIn = true;
      accountScope = auth.user.id;
      existingSites = (await listSitesForUser(auth.user.id))
        .filter((site) => site.templateId === template.manifest.id);
    }
  } catch {
    // Keep the public template preview available if account-specific site status is unavailable.
  }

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
        <p>Eligible accounts can activate one 24-hour free publishing trial for this template on its first successful publication. No payment or owner approval is required. The trial is per template and cannot be activated after a paid or complimentary first publication.</p>
        {startingPlan && planBenefits.length ? (
          <div className="customer-template-plan-summary">
            <h3>Included in the starting plan</h3>
            <ul>{planBenefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
          </div>
        ) : null}
        {existingSites.length ? (
          <div className="customer-template-existing-sites" aria-label="Existing websites using this template">
            <h3>Open an existing website</h3>
            {existingSites.map((site) => (
              <div className="customer-template-existing-site" key={site.id}>
                <strong>{site.name}</strong>
                <Link className="sites-primary-button" href={"/dashboard/sites/" + encodeURIComponent(site.id) + "/edit"}>Edit website</Link>
                {site.templateId === "tpl_gym_membership_manager_v1" ? <Link className="sites-secondary-button" href={"/dashboard/sites/" + encodeURIComponent(site.id) + "/gym"}>Gym Manager</Link> : null}
                {site.deletion ? <span role="status">Deletion requested — use My Sites to review recovery options.</span> : null}
              </div>
            ))}
            <p>You already have a website for this template. Open it instead of creating a duplicate.</p>
          </div>
        ) : !signedIn ? (
          <Link className="primary-button" href={"/login?next=" + encodeURIComponent("/templates/" + template.manifest.slug + "?" + new URLSearchParams({ returnTo, ...(typeof query.draftName === "string" ? { draftName: query.draftName.slice(0,80) } : {}), ...(typeof query.draftTemplate === "string" ? { draftTemplate: query.draftTemplate.slice(0,64) } : {}) }).toString())}>Sign in to use this template</Link>
        ) : canCreateTemplate(template.manifest, templateVersions) ? (
          <CreateSiteDialog templateId={template.manifest.id} templateName={template.manifest.name} accountScope={accountScope} nextPath={returnTo} initialName={query.draftTemplate === template.manifest.id && typeof query.draftName === "string" ? query.draftName.slice(0, 80) : undefined} />
        ) : <p role="status" className="customer-catalogue-note">Website creation is temporarily unavailable for this template. You can still preview it.</p>}
      </section>
      <p className="customer-catalogue-note">This is a read-only preview. Choosing this template creates a private, editable website draft in your workspace.</p>
        </main>
      </div>
    </div>
  );
}
