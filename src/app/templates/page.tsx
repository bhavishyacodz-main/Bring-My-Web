import type { Metadata } from "next";
import Link from "next/link";
import CreateSiteForm from "@/features/templates/create-site-form";
import { canCreateTemplate, listAvailableTemplateVersions } from "@/server/templates/customer-template-availability";
import { listCustomerTemplates } from "@/server/templates/customer-catalogue";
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
  const user = await requireUser("/templates");
  const [sites, trialRedemptions, firstPublications, templateVersions] = await Promise.all([
    listSitesForUser(user.id),
    listTemplateTrialRedemptions(user.id),
    listTemplateFirstPublications(user.id),
    listAvailableTemplateVersions(),
  ]);
  const params = await searchParams;
  const category = params.category === "business" || params.category === "education" ? params.category : undefined;
  const query = typeof params.q === "string" ? params.q.slice(0, 80) : "";
  const draftName = typeof params.draftName === "string" ? params.draftName.slice(0, 80) : undefined;
  const draftTemplate = typeof params.draftTemplate === "string" ? params.draftTemplate : "";
  const templates = listCustomerTemplates({ query, category });
  // Public starting prices come only from the active database-backed catalogue.
  // Distinguish a failed request from a valid but empty catalogue.
  let plans: Awaited<ReturnType<typeof listPublicCommercialPlans>> = [];
  let plansUnavailable = false;
  try {
    plans = await listPublicCommercialPlans();
  } catch {
    plansUnavailable = true;
  }
  const galleryState = new URLSearchParams();
  if (query) galleryState.set("q", query);
  if (category) galleryState.set("category", category);
  if (draftName) galleryState.set("draftName", draftName);
  if (draftTemplate) galleryState.set("draftTemplate", draftTemplate);
  const galleryQuery = galleryState.toString();
  const galleryReturnTo = "/templates" + (galleryQuery ? "?" + galleryQuery : "");

  return (
    <div className="workspace-shell workspace-shell-light customer-workspace-shell">
      <WorkspaceNavigation active="templates" />
      <div className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light"><span>Workspace <span aria-hidden="true">/</span> Template Gallery</span></header>
        <main className="customer-catalogue-shell">
      <header className="customer-catalogue-heading">
        <p className="eyebrow">BringMyWeb templates</p>
        <h1>Choose your website template</h1>
        <p>Explore the published designs, see how they look on different screens, then choose a template before creating your website.</p>
      </header>
      <form className="customer-catalogue-filters" action="/templates" method="get" role="search">
        <label>
          <span>Search templates</span>
          <input type="search" name="q" maxLength={80} placeholder="Search by business type or feature" defaultValue={query} />
        </label>
        <label>
          <span>Category</span>
          <select name="category" defaultValue={category ?? ""}>
            <option value="">All categories</option>
            <option value="business">Business</option>
            <option value="education">Education</option>
          </select>
        </label>
        {draftName ? <input type="hidden" name="draftName" value={draftName} /> : null}
        {draftTemplate ? <input type="hidden" name="draftTemplate" value={draftTemplate} /> : null}
        <button className="primary-button" type="submit">Search</button>
        {(query || category) ? <Link className="secondary-button" href={"/templates" + (draftName || draftTemplate ? "?" + new URLSearchParams({ ...(draftName ? { draftName } : {}), ...(draftTemplate ? { draftTemplate } : {}) }).toString() : "")}>Clear filters</Link> : null}
      </form>

      {plansUnavailable ? (
        <section className="customer-catalogue-empty" role="alert">
          <p>Publishing prices could not be loaded. Template previews remain available.</p>
          <Link className="secondary-button" href={galleryReturnTo}>Retry loading plans</Link>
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
                    <Link className="secondary-button" href={galleryReturnTo}>Retry loading templates</Link>
                  </div>
                </li>
              );
            }
            const existingSite = sites.find((site) => site.templateId === template.id);
            const trial = trialRedemptions?.find((item) => item.template_id === template.id);
            const firstPublication = firstPublications?.find((item) => item.template_id === template.id);
            const trialActive = existingSite?.publishingEntitlementSource === "trial" && Boolean(trial);
            const paidActive = existingSite?.publishingEntitlementSource === "payment";
            const complimentaryActive = existingSite?.publishingEntitlementSource?.startsWith("complimentary");
            const trialStateLabel = paidActive
              ? "Paid plan active"
              : complimentaryActive
                ? "Free publishing access active"
                : trialRedemptions === null || firstPublications === null
                  ? "Trial availability temporarily unavailable"
                  : trialActive
                  ? "Free trial active"
                  : trial
                    ? "Free trial used"
                    : firstPublication
                      ? "Trial not activated"
                      : existingSite?.status === "expired"
                        ? "Website already created · Trial not activated"
                        : "Free trial available";
            const existingSitePath = existingSite
              ? existingSite.templateId === "tpl_gym_membership_manager_v1"
                ? "/dashboard/sites/" + encodeURIComponent(existingSite.id) + "/gym"
                : "/dashboard/sites/" + encodeURIComponent(existingSite.id) + "/edit"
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
                      Free to customize · {startingPlan === null ? "Publishing price currently unavailable" : (template.id === "tpl_gym_membership_manager_v1" ? "Manager access from ₹" : "Publishing from ₹") + startingPlan.priceInr.toLocaleString("en-IN") + " for " + (template.id === "tpl_gym_membership_manager_v1" ? (startingPlan.durationDays === 30 ? "1 month" : startingPlan.durationDays === 90 ? "3 months" : "6 months") : startingPlan.durationDays + " days")}
                    </p>;
                  })()}
                  <ul className="customer-template-tags">{template.useCases.slice(0, 5).map((useCase) => <li key={useCase}>{useCase}</li>)}</ul>
                  <Link className="secondary-button" href={"/templates/" + template.slug + "?" + new URLSearchParams({
                    returnTo: galleryReturnTo,
                    ...(draftName ? { draftName } : {}),
                    ...(draftTemplate ? { draftTemplate } : {}),
                  }).toString()}>Preview Website</Link>
                  {existingSite
                    ? <Link className="primary-button" href={existingSitePath}>{template.id === "tpl_gym_membership_manager_v1" ? "Open Gym Manager" : "Open website editor"}</Link>
                    : canCreateTemplate(templatePackage.manifest, templateVersions) ? <CreateSiteForm templateId={template.id} templateName={template.name} nextPath={galleryReturnTo} initialName={draftTemplate === template.id ? draftName : undefined} />
                    : <div role="status" className="customer-catalogue-note"><p>This template can't be used right now. You can still preview it or choose another template.</p><Link className="secondary-button" href={galleryReturnTo}>Reload templates</Link></div>}
                  {trialRedemptions !== null && !trial && !existingSite && canCreateTemplate(templatePackage.manifest, templateVersions) ? <p className="customer-catalogue-note">24-hour free publishing trial available. It starts only when your first publication succeeds.</p> : null}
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
          {(query || category) ? <Link className="secondary-button" href="/templates">View all templates</Link> : null}
        </section>
      )}
      <p className="customer-catalogue-note">Only released templates appear in this catalogue. Previewing a template never creates a website or saves a draft.</p>
        </main>
      </div>
    </div>
  );
}
