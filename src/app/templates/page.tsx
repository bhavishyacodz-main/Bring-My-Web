import type { Metadata } from "next";
import Link from "next/link";
import { TemplateSearchFilters } from "@/features/templates/template-search-filters";
import { canCreateTemplate, listAvailableTemplateVersions } from "@/server/templates/customer-template-availability";
import { listCustomerTemplates } from "@/server/templates/customer-catalogue";
import { listPublishedTemplates } from "@/features/templates/template-registry";
import { listCustomerTemplateCategories } from "@/features/templates/customer-catalogue";
import { formatPlanDuration } from "@/features/billing/format-plan-duration";
import { getTemplateTrialStatus } from "@/features/templates/template-trial-status";
import CreateSiteDialog from "@/features/templates/create-site-dialog";
import { getTemplatePackage } from "@/features/templates/template-registry";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { requireUser } from "@/server/auth/require-user";
import { listSitesForUser } from "@/server/sites/list-sites";
import { listTemplateFirstPublications, listTemplateTrialRedemptions } from "@/server/sites/list-template-trial-redemptions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Website templates",
  description: "Browse published BringMyWeb website templates and preview them before creating your website.",
};

export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; draftName?: string; draftTemplate?: string }>;
}) {
  const params = await searchParams;
  const publishedPackages = listPublishedTemplates();
  const categories = listCustomerTemplateCategories(publishedPackages);
  const requestedCategory = typeof params.category === "string" ? params.category : "";
  const category = categories.includes(requestedCategory as "business" | "education")
    ? requestedCategory as "business" | "education"
    : undefined;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const draftName = typeof params.draftName === "string" ? params.draftName.trim().slice(0, 80) || undefined : undefined;
  const requestedDraftTemplate = typeof params.draftTemplate === "string" ? params.draftTemplate : "";
  const draftTemplate = publishedPackages.some((item) => item.manifest.id === requestedDraftTemplate)
    ? requestedDraftTemplate
    : "";
  const galleryState = new URLSearchParams();
  if (query) galleryState.set("q", query);
  if (category) galleryState.set("category", category);
  if (draftName) galleryState.set("draftName", draftName);
  if (draftTemplate) galleryState.set("draftTemplate", draftTemplate);
  const galleryQuery = galleryState.toString();
  const galleryReturnTo = "/templates" + (galleryQuery ? "?" + galleryQuery : "");
  const user = await requireUser(galleryReturnTo);
  const [sites, trialRedemptions, firstPublications, templateVersions, planResult] = await Promise.all([
    listSitesForUser(user.id),
    listTemplateTrialRedemptions(user.id),
    listTemplateFirstPublications(user.id),
    listAvailableTemplateVersions(),
    listPublicCommercialPlans().then((value) => ({ plans: value, unavailable: false }))
      .catch(() => ({ plans: [], unavailable: true })),
  ]);
  const templates = listCustomerTemplates({ query, category });
  // Public starting prices come only from the active database-backed catalogue.
  // Distinguish a failed request from a valid but empty catalogue.
  const plans = planResult.plans;
  const plansUnavailable = planResult.unavailable;

  return (
    <div className="workspace-shell workspace-shell-light customer-workspace-shell">
      <WorkspaceNavigation active="templates" accountLabel={user.email ?? "Your account"} />
      <div className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light"><span>Template Gallery</span></header>
        <main className="customer-catalogue-shell">
      <header className="customer-catalogue-heading">
        <h1>Choose your template</h1>
        <p>Customize your website for free. Preview a design, make it yours, and publish when you're ready.</p>
      </header>
      <TemplateSearchFilters
        query={query}
        category={category}
        draftName={draftName}
        draftTemplate={draftTemplate}
        categories={categories}
        suggestions={[...new Set(publishedPackages.flatMap((item) => [item.manifest.name, ...item.manifest.useCases]))].slice(0, 16)}
      />
      <p className="customer-catalogue-count" aria-live="polite">{templates.length} {templates.length === 1 ? "template" : "templates"} available</p>

      {plansUnavailable ? (
        <section className="customer-catalogue-empty" role="alert">
          <p>Publishing prices could not be loaded. Template previews remain available.</p>
          <Link className="secondary-button" href={galleryReturnTo}>Retry</Link>
        </section>
      ) : !plans.length ? (
        <p className="customer-catalogue-note">No publishing plans are currently available. You can still preview the templates.</p>
      ) : null}
      {templates.length ? (
        <ul className="customer-template-grid">
          {templates.map((template) => {
            const templatePackage = getTemplatePackage(template.id);
            if (!templatePackage) {
              return (
                <li className="customer-template-card" key={template.id}>
                  <div className="customer-template-card-copy" role="status">
                    <p className="template-dev-meta">Temporarily unavailable</p>
                    <h2>{template.name}</h2>
                    <p>This template is listed as published, but its approved content package could not be loaded. You can refresh the gallery later; no draft has been created.</p>
                    <Link className="secondary-button" href={galleryReturnTo}>Try again</Link>
                  </div>
                </li>
              );
            }
            const existingSite = sites.find((site) => site.templateId === template.id);
            const trial = trialRedemptions.available ? trialRedemptions.records.find((item) => item.template_id === template.id) : undefined;
            const firstPublication = firstPublications.available ? firstPublications.records.find((item) => item.template_id === template.id) : undefined;
            const trialStatus = getTemplateTrialStatus({
              trialHistoryAvailable: trialRedemptions.available,
              firstPublicationHistoryAvailable: firstPublications.available,
              hasRedemption: Boolean(trial),
              hasFirstPublication: Boolean(firstPublication),
              activeTrial: existingSite?.publishingEntitlementSource === "trial" && Boolean(trial) && Date.parse(trial.expires_at) > Date.now(),
              expiredTrial: Boolean(trial) && Date.parse(trial.expires_at) <= Date.now(),
            });
            const paidActive = existingSite?.publishingEntitlementSource === "payment";
            const complimentaryActive = existingSite?.publishingEntitlementSource?.startsWith("complimentary");
            const trialStateLabel = paidActive ? "Paid plan active"
              : complimentaryActive ? "Free publishing access active"
              : trialStatus === "active" ? "Free trial active"
              : trialStatus === "used" ? "Trial already used"
              : trialStatus === "eligible" ? "24-hour trial available on first publication"
              : "Trial availability temporarily unavailable";
            const existingSitePath = existingSite
              ? "/dashboard/sites/" + encodeURIComponent(existingSite.id) + "/edit"
              : "";
            return (
              <li className="customer-template-card" key={template.id}>
                <TemplatePreviewFrame templateId={template.id} document={templatePackage.defaultDocument} compact />
                <div className="customer-template-card-copy">
                  <p className="template-dev-meta">{template.category === "education" ? "Education" : "Business"} website</p>
                  <h2>{template.name}</h2>
                  <p className="customer-template-trial-state" aria-live="polite">{existingSite ? "Website already created" : "Website not created yet"} · {trialStateLabel}</p>
                  <p>{template.description}</p>
                  {(() => {
                    const templatePlans = plans.filter((plan) => plan.templateId === template.id);
                    const startingPlan = templatePlans.sort((a, b) => a.priceInr - b.priceInr)[0] ?? null;
                    return <p className="customer-template-publishing">
                      Free to customize · {startingPlan === null ? "Publishing price currently unavailable" : (template.id === "tpl_gym_membership_manager_v1" ? "Gym Manager and publishing access from ₹" : "Publishing from ₹") + startingPlan.priceInr.toLocaleString("en-IN") + " for " + formatPlanDuration(startingPlan.durationDays)}
                    </p>;
                  })()}
                  <ul className="customer-template-tags">{template.useCases.slice(0, 5).map((useCase) => <li key={useCase}>{useCase}</li>)}</ul>
                  <Link className="secondary-button" href={"/templates/" + template.slug + "?" + new URLSearchParams({
                    returnTo: galleryReturnTo,
                    ...(draftName ? { draftName } : {}),
                    ...(draftTemplate ? { draftTemplate } : {}),
                  }).toString()}>Preview</Link>
                  {existingSite
                    ? <div className="customer-template-existing-actions">
                        <Link className="primary-button" href={existingSitePath}>Edit website</Link>
                        {template.id === "tpl_gym_membership_manager_v1" ? <Link className="secondary-button" href={"/dashboard/sites/" + encodeURIComponent(existingSite.id) + "/gym"}>Gym Manager</Link> : null}
                      </div>
                    : canCreateTemplate(templatePackage.manifest, templateVersions) ? <CreateSiteDialog templateId={template.id} templateName={template.name} accountScope={user.id} nextPath={galleryReturnTo} initialName={draftTemplate === template.id ? draftName : undefined} />
                    : <div role="status" className="customer-catalogue-note"><p>This template can't be used right now. You can still preview it or choose another template.</p><Link className="secondary-button" href={galleryReturnTo}>Try again</Link></div>}
                  {trialStatus === "eligible" ? <p className="customer-catalogue-note">A 24-hour free publishing trial may be activated when your first publication succeeds. No payment is needed to customize.</p> : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <section className="customer-catalogue-empty" aria-live="polite">
          <h2>{query || category ? "No templates match your search" : "No templates are available right now"}</h2>
          <p>{query || category
            ? "Try another search or choose All categories to see the available templates."
            : "There are no templates to browse at the moment. Please check back later."}</p>
          {(query || category) ? <Link className="secondary-button" href="/templates">Clear filters</Link> : null}
        </section>
      )}
      <p className="customer-catalogue-note">Only released templates appear in this catalogue. Previewing a template never creates a website or saves a draft.</p>
        </main>
      </div>
    </div>
  );
}
