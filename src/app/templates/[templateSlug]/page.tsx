import { Suspense } from "react";
import {Related} from "@/features/designs/related";
import {topicFor,topicLabel,topics} from "@/features/designs/categories";
import "../launch.css";
import { designFor } from "@/features/templates/instant/model";
import { matchesGalleryDesign } from "@/features/templates/classlink/model";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import CreateSiteDialog from "@/features/templates/create-site-dialog";
import { ThemeControl } from "@/features/theme/theme-control";
import { canCreateTemplate, listAvailableTemplateVersions } from "@/server/templates/customer-template-availability";
import { getCustomerTemplate } from "@/server/templates/customer-catalogue";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { getCustomerPlanBenefits } from "@/features/templates/customer-plan-benefits";
import { createClient } from "@/lib/supabase/server";
import { listSitesForUser } from "@/server/sites/list-sites";
import { formatPlanDuration } from "@/features/billing/format-plan-duration";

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
  const [plansResult, templateVersions, account] = await Promise.all([
    listPublicCommercialPlans().catch(() => null),
    listAvailableTemplateVersions(),
    loadAccountSites(template.manifest.id),
  ]);
  const plansUnavailable = plansResult === null;
  const plans = plansResult ?? [];
  const { signedIn, siteLookupFailed, accountScope, accountLabel, existingSites } = account;
  const startingPlan = plans
    .filter((plan) => plan.templateId === template.manifest.id)
    .sort((a, b) => a.priceInr - b.priceInr)[0] ?? null;
  const topic=topicFor(template.manifest.slug);
  const planBenefits = startingPlan ? getCustomerPlanBenefits(startingPlan, template.manifest.category) : [];
  const startingPlanDuration = startingPlan ? formatPlanDuration(startingPlan.durationDays) : "";
  const hasExisting = existingSites.length > 0 && !designFor(template.manifest.id)?.multiple;
  const singleSite = hasExisting && existingSites.length === 1 ? existingSites[0] : undefined;
  const editAction = siteLookupFailed ? (
          <p role="alert">We couldn’t check your websites. <Link href={returnTo}>Retry in the gallery</Link></p>
        ) : hasExisting ? (
          <div className="customer-template-existing-sites" aria-label="Existing websites using this template">

            {existingSites.map((site) => (
              <div className="customer-template-existing-site" key={site.id}>
                <strong>{site.name}</strong>
                {site.deletion ? <Link className="secondary-button" href="/dashboard">Review deletion in My Sites</Link> : <>
                <Link className="sites-primary-button" href={"/dashboard/sites/" + encodeURIComponent(site.id) + "/edit"}>Edit website</Link>
                {designFor(template.manifest.id)?.inbox !== "" && <Link className="secondary-button" href={"/dashboard/enquiries?site=" + encodeURIComponent(site.id)}>Open dashboard</Link>}
                </>}
              </div>
            ))}
          </div>
        ) : !signedIn ? (
          <Link className="primary-button" href={"/login?next=" + encodeURIComponent("/templates/" + template.manifest.slug + "?" + new URLSearchParams({ returnTo, ...(typeof query.draftName === "string" ? { draftName: query.draftName.slice(0,80) } : {}), ...(typeof query.draftTemplate === "string" ? { draftTemplate: query.draftTemplate.slice(0,64) } : {}) }).toString())}>Sign in to edit</Link>
        ) : canCreateTemplate(template.manifest, templateVersions) ? (
          <CreateSiteDialog templateId={template.manifest.id} templateName={template.manifest.name} accountScope={accountScope} nextPath={returnTo} initialName={query.draftTemplate === template.manifest.id && typeof query.draftName === "string" ? query.draftName.slice(0, 80) : undefined} />
        ) : <p role="status" className="customer-catalogue-note">We couldn’t confirm that this version is available for editing. <Link href={returnTo}>Retry in the gallery</Link></p>;
  return (
    <div className={"workspace-shell workspace-shell-light customer-workspace-shell" + (signedIn ? "" : " preview-guest")}>
      {signedIn && <WorkspaceNavigation active="templates" accountLabel={accountLabel} />}
      <div className="workspace-main">

        <main className="customer-template-detail-shell">
      <div className="bm-detail-nav"><Link className="template-preview-back" href={signedIn ? returnTo : "/"}>← {signedIn ? "Template Gallery" : "BringMyWeb"}</Link>{!signedIn && <ThemeControl />}</div>
      <header className="customer-template-detail-heading">

        <Link className="bm-eyebrow" href={"/templates?category="+topics[topic][0]}>{topicLabel(topic)}</Link><h1>{template.manifest.name}</h1>
        <p>{template.manifest.description}</p>
        <div className="bm-detail-meta">
          <span>Free to customize</span>
          {startingPlan ? <span>From ₹{startingPlan.priceInr.toLocaleString("en-IN")} · {startingPlanDuration}</span> : <span>{plansUnavailable ? "Publishing prices unavailable" : "No publishing plan available"}</span>}
        </div>
        <div className="catalogue-edit-actions">
        {editAction}
        </div>
      </header>
      <TemplatePreviewFrame templateId={template.manifest.id} document={template.defaultDocument} startExpanded={!query.draftTemplate}
        editAction={singleSite && !singleSite.deletion && !siteLookupFailed
          ? <Link className="primary-button" href={"/dashboard/sites/" + encodeURIComponent(singleSite.id) + "/edit"}>Edit website</Link>
          : hasExisting || siteLookupFailed || (signedIn && !canCreateTemplate(template.manifest, templateVersions)) ? undefined : editAction}
        planSummary={startingPlan ? "From ₹" + startingPlan.priceInr.toLocaleString("en-IN") + " · " + startingPlanDuration : "See publishing details"} />
      <section className="customer-template-create" aria-labelledby="create-site-title">
        <h2 id="create-site-title">Publishing your website</h2>
        <p>Start with a private, editable website draft. {template.manifest.id === "tpl_gym_membership_manager_v1" ? "Gym Manager access starts at " : "Publishing is optional and starts at "}{startingPlan ? "₹" + startingPlan.priceInr.toLocaleString("en-IN") + " for " + startingPlanDuration : plansUnavailable ? "unavailable while publishing plans are being checked" : "not currently available"}.</p>
        {designFor(template.manifest.id)?.trial === false ? <p>Preview privately for free. Choose a paid plan to share your link. No automatic renewal.</p> : <p>Eligible accounts can activate one 24-hour free publishing trial for this template on its first successful publication. No payment or owner approval is required. The trial is per template and cannot be activated after a paid or complimentary first publication.</p>}
        {startingPlan && planBenefits.length ? (
          <div className="customer-template-plan-summary">
            <h3>Included in the starting plan</h3>
            <ul>{planBenefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
          </div>
        ) : null}

      </section>
      <p className="customer-catalogue-note">Private previews never send responses.</p>
        {signedIn && (
          <Suspense fallback={null}>
            <Related topic={topic} path={"/templates/" + template.manifest.slug} />
          </Suspense>
        )}
        </main>
      </div>
    </div>
  );
}

async function loadAccountSites(templateId: string) {
  let signedIn = false;
  let siteLookupFailed = false;
  let accountScope = "";
  let accountLabel = "Your account";
  let existingSites: Awaited<ReturnType<typeof listSitesForUser>> = [];
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      signedIn = true;
      accountScope = auth.user.id;
      accountLabel = auth.user.email ?? accountLabel;
      existingSites = (await listSitesForUser(auth.user.id))
        .filter((site) => matchesGalleryDesign(site, templateId));
    }
  } catch {
    siteLookupFailed = signedIn;
  }
  return { signedIn, siteLookupFailed, accountScope, accountLabel, existingSites };
}
