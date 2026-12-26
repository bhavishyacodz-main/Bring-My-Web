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
import { getTemplateGallerySiteLifecycleLabel } from "@/features/templates/template-gallery-state";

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
  const [sitesResult, trialsResult, publicationsResult, versionsResult, plansResult] = await Promise.allSettled([
    listSitesForUser(user.id), listTemplateTrialRedemptions(user.id), listTemplateFirstPublications(user.id),
    listAvailableTemplateVersions(), listPublicCommercialPlans(),
  ]);
  const sites = sitesResult.status === "fulfilled" ? sitesResult.value : null;
  const trialRedemptions = trialsResult.status === "fulfilled" ? trialsResult.value : { available: false as const };
  const firstPublications = publicationsResult.status === "fulfilled" ? publicationsResult.value : { available: false as const };
  const templateVersions = versionsResult.status === "fulfilled" ? versionsResult.value : null;
  const plans = plansResult.status === "fulfilled" ? plansResult.value : [];
  const plansUnavailable = plansResult.status === "rejected";
  const templates = listCustomerTemplates({ query, category });

  return (
    <div className="workspace-shell workspace-shell-light customer-workspace-shell">
      <WorkspaceNavigation active="templates" accountLabel={user.email ?? "Your account"} />
      <div className="workspace-main">
        <main className="customer-catalogue-shell">
      <header className="customer-catalogue-heading">
        <p className="customer-catalogue-eyebrow">WEBSITE TEMPLATES</p>
        <h1>Start with a design you love.</h1>
        <p>Choose a ready-made design, make it yours, and publish when you&apos;re ready.</p>
        <div className="customer-catalogue-promise" aria-label="BringMyWeb pricing model">
          <span><strong>Create free</strong><small>Start your website</small></span>
          <span><strong>Edit free</strong><small>Customize everything</small></span>
          <span><strong>Pay to publish</strong><small>One-time plans</small></span>
        </div>
      </header>
      <TemplateSearchFilters
        query={query}
        category={category}
        draftName={draftName}
        draftTemplate={draftTemplate}
        categories={categories}
        suggestions={[...new Set(publishedPackages.flatMap((item) => [item.manifest.name, ...item.manifest.useCases]))].slice(0, 16)}
      />
      <div className="customer-catalogue-results"><strong>{templates.length} {templates.length === 1 ? "design" : "designs"}</strong><span>Choose a design to preview or start editing.</span></div>

      {templateVersions === null ? (
        <section className="customer-catalogue-empty" role="alert">
          <p>We couldn&apos;t check which templates are ready to use. You can still preview designs.</p>
          <Link className="secondary-button" href={galleryReturnTo}>Retry template availability</Link>
        </section>
      ) : null}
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
                    <p>This template is temporarily unavailable. You can try again later; no website has been created.</p>
                    <Link className="secondary-button" href={galleryReturnTo}>Try again</Link>
                  </div>
                </li>
              );
            }
            const existingSites = sites?.filter((site) => site.templateId === template.id) ?? [];
            const templateTrials = trialRedemptions.available ? trialRedemptions.records.filter((item) => item.template_id === template.id) : [];
            const firstPublication = firstPublications.available ? firstPublications.records.find((item) => item.template_id === template.id) : undefined;
            const firstPublicationExists = Boolean(firstPublication);
            const siteTrialStatusAvailable = sites !== null && existingSites.every((site) => site.trialStatusAvailable === true);
            const hasActiveTrialSite = existingSites.some((site) => site.publishingEntitlementSource === "trial" && templateTrials.some((trial) => trial.site_id === site.id));
            const trialServerNow = existingSites.find((site) => site.serverNow)?.serverNow ?? new Date().toISOString();
            const expiredTrial = templateTrials.length > 0 && templateTrials.every((trial) => Date.parse(trial.expires_at) <= Date.parse(trialServerNow));
            const trialStatus = getTemplateTrialStatus({ trialHistoryAvailable: siteTrialStatusAvailable && trialRedemptions.available, firstPublicationHistoryAvailable: firstPublications.available, hasRedemption: templateTrials.length > 0, hasFirstPublication: firstPublicationExists, activeTrial: hasActiveTrialSite, expiredTrial });
            const paidActive = existingSites.some((site) => site.publishingEntitlementSource === "payment");
            const complimentaryActive = existingSites.some((site) => site.publishingEntitlementSource?.startsWith("complimentary") === true);
            const trialStateLabel = paidActive ? "Paid plan active" : complimentaryActive ? "Free publishing access active" : trialStatus === "active" ? "Free trial active" : trialStatus === "expired" ? "24-hour trial expired" : trialStatus === "used" ? (templateTrials.length > 0 || firstPublication?.entitlement_source === "trial" ? "Trial already used" : "Trial unavailable after first publication") : trialStatus === "eligible" ? "24-hour trial may be available on first publication" : "Trial availability temporarily unavailable";
            return (
              <li className="customer-template-card" key={template.id}>
                <TemplatePreviewFrame templateId={template.id} document={templatePackage.defaultDocument} compact />
                <div className="customer-template-card-copy">
                  <p className="customer-template-card-kicker">{template.useCases[0] ?? (template.category === "education" ? "Education website" : "Business website")}</p>
                  <h2>{template.name}</h2>
                  <p className="customer-template-trial-state" aria-live="polite">{existingSites.length ? existingSites.length + (existingSites.length === 1 ? " website already created" : " websites already created") + " · " : ""}{trialStateLabel}</p>
                  {sites !== null && trialStatus === "unavailable" ? <p className="customer-catalogue-note"><Link href={galleryReturnTo}>Refresh trial eligibility</Link></p> : null}
                  <p>{template.description}</p>
                  {(() => {
                    const templatePlans = plans.filter((plan) => plan.templateId === template.id);
                    const startingPlan = templatePlans.sort((a, b) => a.priceInr - b.priceInr)[0] ?? null;
                    const priceLabel = plansUnavailable ? "Publishing price couldn't be loaded" : startingPlan === null ? "No publishing plan currently available" : (template.id === "tpl_gym_membership_manager_v1" ? "Gym Manager and publishing access from ₹" : "Publishing from ₹") + startingPlan.priceInr.toLocaleString("en-IN") + " for " + formatPlanDuration(startingPlan.durationDays);
                    return <>
                      <p className="customer-template-publishing">{priceLabel}</p>
                      {startingPlan ? <p className="customer-catalogue-note">One-time purchase · no automatic renewal.</p> : null}
                    </>;
                  })()}
                  <ul className="customer-template-tags">{template.useCases.slice(0, 3).map((useCase) => <li key={useCase}>{useCase}</li>)}</ul>
                  <Link className="secondary-button customer-template-preview-action" href={"/templates/" + template.slug + "?" + new URLSearchParams({
                    returnTo: galleryReturnTo,
                    ...(draftName ? { draftName } : {}),
                    ...(draftTemplate ? { draftTemplate } : {}),
                  }).toString()}>Preview design</Link>
                  {sites === null ? (
                    <div role="alert" className="customer-catalogue-note"><p>We couldn&apos;t check your existing websites. Refresh before creating another website.</p><Link className="secondary-button" href={galleryReturnTo}>Refresh website status</Link></div>
                  ) : existingSites.length ? (
                    <div className="customer-template-existing-sites" aria-label="Existing websites using this template" style={{ display: "grid", gap: 10, marginTop: 12 }}>
                      {existingSites.map((site) => <div className="customer-template-existing-site" key={site.id} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, border: "1px solid var(--border)", borderRadius: 12, padding: 12 }}>
                        <div className="customer-template-existing-site-copy" style={{ display: "grid", gap: 4 }}><strong>{site.name}</strong><span>{getTemplateGallerySiteLifecycleLabel(site)}</span></div>
                        <div className="customer-template-existing-actions">
                          {site.deletion ? <Link className="secondary-button" href="/dashboard">Review in My Sites</Link> : <>
                            <Link className="primary-button" href={"/dashboard/sites/" + encodeURIComponent(site.id) + "/edit"}>Edit website</Link>
                            {template.id === "tpl_gym_membership_manager_v1" ? <Link className="secondary-button" href={"/dashboard/sites/" + encodeURIComponent(site.id) + "/gym"}>Gym Manager</Link> : null}
                          </>}
                        </div>
                      </div>)}
                    </div>
                  ) : canCreateTemplate(templatePackage.manifest, templateVersions) ? (
                    <CreateSiteDialog templateId={template.id} templateName={template.name} accountScope={user.id} nextPath={galleryReturnTo} initialName={draftTemplate === template.id ? draftName : undefined} />
                  ) : <div role="status" className="customer-catalogue-note"><p>This template is temporarily unavailable for website creation. You can still preview it or choose another template.</p></div>}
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
      <p className="customer-catalogue-note">Browse available website designs. Previewing a template won&apos;t create a website or save a draft.</p>
        </main>
      </div>
    </div>
  );
}
