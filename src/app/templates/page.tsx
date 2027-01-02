import {effectiveListingPlans} from "@/features/designs/listing-prices";
import {designs} from "@/server/templates/studio";
import {seed} from "@/features/designs/package";
import { designFor } from "@/features/templates/instant/model";
import { matchesGalleryDesign } from "@/features/templates/classlink/model";
import type { Metadata } from "next";
import Link from "next/link";
import { TemplateSearchFilters } from "@/features/templates/template-search-filters";
import { canCreateTemplate, listAvailableTemplateVersions } from "@/server/templates/customer-template-availability";
import { listCustomerTemplates } from "@/server/templates/customer-catalogue";
import { launchTemplates } from "@/server/templates/customer-catalogue";
import "./launch.css";
import "./discovery.css";
import { TemplateShare } from "./template-share";
import {groups,topics,isTopic,topicFor,topicLabel,searchDesign,matchesTopic} from "@/features/designs/categories";
import { formatPlanDuration } from "@/features/billing/format-plan-duration";
import { getTemplateTrialStatus } from "@/features/templates/template-trial-status";
import CreateSiteDialog from "@/features/templates/create-site-dialog";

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
  searchParams: Promise<{ q?: string; category?: string; feature?: string; draftName?: string; draftTemplate?: string }>;
}) {
  const params = await searchParams;
  const publishedPackages = launchTemplates();
  const requested = params.category;
  const category = typeof requested==="string"&&(Object.hasOwn(groups,requested)||isTopic(requested))?requested:undefined;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const feature = ["responses", "catalogue", "profile"].includes(params.feature ?? "") ? params.feature : undefined;
  const draftName = typeof params.draftName === "string" ? params.draftName.trim().slice(0, 80) || undefined : undefined;
  const requestedDraftTemplate = typeof params.draftTemplate === "string" ? params.draftTemplate : "";
  const draftTemplate = publishedPackages.some((item) => item.manifest.id === requestedDraftTemplate) || /^studio_[a-f0-9-]{36}$/.test(requestedDraftTemplate)
    ? requestedDraftTemplate
    : "";
  const galleryState = new URLSearchParams();
  if (query) galleryState.set("q", query);
  if (category) galleryState.set("category", category);
  if (feature) galleryState.set("feature", feature);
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
  const listings=await designs().catch(()=>null);
  const all=listCustomerTemplates()
  const available=[...all.map(t=>topicFor(t.slug)),...(listings??[]).map(({package:p})=>topicFor(p.base,p.topic,!!p.menu))];
  const featureOptions = [
    ...(all.some(t => Boolean(designFor(t.slug)?.inbox)) || (listings ?? []).some(t => Boolean(t.package.forms) || t.package.base === "digital-invitation") ? [{ value: "responses", label: "Collect responses" }] : []),
    ...(all.some(t => designFor(t.slug)?.slug === "product-catalogue") || (listings ?? []).some(t => Boolean(t.package.menu)) ? [{ value: "catalogue", label: "Product catalogue" }] : []),
    ...(all.some(t => ["interactive-resume", "marriage-biodata"].includes(designFor(t.slug)?.slug ?? "")) || (listings ?? []).some(t => Boolean(t.package.profile)) ? [{ value: "profile", label: "Profile & portfolio" }] : []),
  ];
  const categories=Object.keys(topics).filter(t=>available.some(a=>a===t)||category===t);
  const imported=(listings??[]).filter(({package:p})=>{
    const t=topicFor(p.base,p.topic,!!p.menu)
    return matchesTopic(t,category)&&(!feature||(feature==="responses"?(Boolean(p.forms)||p.base==="digital-invitation"):feature==="catalogue"?Boolean(p.menu):Boolean(p.profile)))&&searchDesign(t,query,[p.name,p.description,p.base,p.menu?"WhatsApp food order cart":""])
  });
  const templates=all.filter(p=>{
    const t=topicFor(p.slug)
    return matchesTopic(t,category)&&(!feature||(feature==="responses"?Boolean(designFor(p.slug)?.inbox):feature==="catalogue"?designFor(p.slug)?.slug==="product-catalogue":["interactive-resume","marriage-biodata"].includes(designFor(p.slug)?.slug??"")))&&searchDesign(t,query,[p.name,p.description,p.slug,...p.tags,...p.useCases])
  });
  const detailHref=(id:string)=>"/templates/design/"+id+"?"+new URLSearchParams({returnTo:galleryReturnTo,...(draftName?{draftName}:{}),...(draftTemplate?{draftTemplate}:{})});
  return (
    <div className="workspace-shell workspace-shell-light customer-workspace-shell">
      <WorkspaceNavigation active="templates" accountLabel={user.email ?? "Your account"} />
      <div className="workspace-main">
        <main className="customer-catalogue-shell bm-discovery">
      <header className="customer-catalogue-heading">

        <small className="bm-eyebrow">Template Gallery</small>
        <h1>What will you <em>create?</em></h1>
        <p>Start with a free draft. Your edits stay private until you publish.</p>
      </header>
      {available.length > 0 || query || category ? <TemplateSearchFilters
        query={query}
        category={category}
        feature={feature}
        features={featureOptions}
        draftName={draftName}
        draftTemplate={draftTemplate}
        categories={categories} counts={Object.fromEntries(["",...Object.keys(groups)].map(k=>[k,available.filter(t=>matchesTopic(t,k)).length]))}
        suggestions={[...new Set([...all.map(t=>t.name),...(listings??[]).map(t=>t.package.name),...all.flatMap(t=>t.useCases)])].slice(0, 16)}
      /> : null}

      {templateVersions === null ? (
        <section className="customer-catalogue-empty" role="alert">
          <p>We couldn&apos;t check which templates are ready to use. You can still preview designs.</p>
          <Link className="secondary-button" href={galleryReturnTo}>Retry template availability</Link>
        </section>
      ) : null}
      {plansUnavailable ? (
        <section className="customer-catalogue-empty" role="alert">
          <p>Publishing prices could not be loaded. Editing is free.</p>
          <Link className="secondary-button" href={galleryReturnTo}>Retry</Link>
        </section>
      ) : !plans.length ? (
        <p className="customer-catalogue-note">Publishing plans are currently unavailable. Editing is free.</p>
      ) : null}
      {listings===null&&<p role="status">Additional designs could not load. Refresh to try again.</p>}
      <div className="bm-results"><strong aria-live="polite">{templates.length+imported.length} {templates.length+imported.length===1?"template":"templates"}</strong><span>Free to edit · Preview before publishing</span></div>
      {templates.length || imported.length ? (
        <ul className="customer-template-grid">
          {imported.map(({id,package:p,price_overrides,author_name,custom_durations,gallery_badge})=>{
            const base=designFor(p.base)!;
            const pkg=publishedPackages.find(t=>t.manifest.id===base.id);
            const prior=!base.multiple&&sites?.find(site=>site.templateId===base.id);
            const prices=effectiveListingPlans(plans.filter(t=>t.templateId===base.id),price_overrides,custom_durations);
            return <li className="customer-template-card" key={id}>
              <div className="gallery-showcase"><Link className="bm-hit" href={detailHref(id)} aria-label={"View "+p.name}><span>View details →</span></Link><div className="gallery-window"><TemplatePreviewFrame templateId={base.id} document={seed(p)} compact/></div></div>
              <div className="customer-template-card-copy">
              <p className="customer-template-card-kicker">{gallery_badge&&<strong>{gallery_badge} · </strong>}{topicLabel(topicFor(p.base,p.topic,!!p.menu))}</p><h2>{p.name}</h2><small>{author_name}</small>
              <TemplateShare name={p.name} path={"/templates/design/"+id} />
              <p className="bm-price">{prices.sort((a,b)=>a.priceInr-b.priceInr).slice(0,1).map(t=>"From ₹"+t.priceInr+" · "+formatPlanDuration(t.durationDays)).join(" · ")||"Pricing unavailable"}</p>
              <div className="bm-quick"><details open={draftTemplate==="studio_"+id||undefined}><summary>Quick edit</summary><div><p>{p.description}</p>
              {sites===null?<Link href={galleryReturnTo}>Refresh website status</Link>:prior?<><p>This design shares the one-site limit with {base.name}. Your existing site is unchanged.</p><Link className="secondary-button" href={"/dashboard/sites/"+prior.id+"/edit"}>Open existing site</Link></>:pkg&&canCreateTemplate(pkg.manifest,templateVersions)?<CreateSiteDialog templateId={"studio_"+id} templateName={p.name} accountScope={user.id} nextPath={galleryReturnTo}/>:<p>Editing temporarily unavailable</p>}</div></details>
              <Link href={detailHref(id)} className="bm-preview">Preview design →</Link></div>
              </div></li>
          })}
          {templates.map((template) => {
            const templatePackage = publishedPackages.find(p => p.manifest.id === template.id);
            if (!templatePackage) {
              return (
                <li className="customer-template-card" key={template.id}>
                  <div className="customer-template-card-copy" role="status">
                    <p className="template-dev-meta">Temporarily unavailable</p>
                    <h2>{template.name}</h2>
                  <p>{template.description}</p>
                    <p>This template is temporarily unavailable. You can try again later; no website has been created.</p>
                    <Link className="secondary-button" href={galleryReturnTo}>Try again</Link>
                  </div>
                </li>
              );
            }
            const existingSites = sites?.filter((site) => matchesGalleryDesign(site, template.id)) ?? [];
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
            const trialStateLabel = designFor(template.id)?.trial === false ? "Free private preview · Paid publishing only" : paidActive ? "Paid plan active" : complimentaryActive ? "Free publishing access active" : trialStatus === "active" ? "Free trial active" : trialStatus === "expired" ? "24-hour trial expired" : trialStatus === "used" ? (templateTrials.length > 0 || firstPublication?.entitlement_source === "trial" ? "Trial already used" : "Trial unavailable after first publication") : trialStatus === "eligible" ? "24-hour trial may be available on first publication" : "Trial availability temporarily unavailable";
            return (
              <li className="customer-template-card" key={template.id}>
                <div className="gallery-showcase">
                  <Link className="bm-hit" href={"/templates/"+template.slug+"?"+new URLSearchParams({returnTo:galleryReturnTo,...(draftName?{draftName}:{}),...(draftTemplate?{draftTemplate}:{})})} aria-label={"View "+template.name}><span>View details →</span></Link>
                  <div className="gallery-window">

                    <TemplatePreviewFrame templateId={template.id} document={templatePackage.defaultDocument} compact />
                  </div>
                </div>
                <div className="customer-template-card-copy">
                  <p className="customer-template-card-kicker">{topicLabel(topicFor(template.slug))}</p>
                  <h2>{template.name}</h2>
                  <TemplateShare name={template.name} path={"/templates/"+template.slug} />
                  <div className="bm-quick"><details open={draftTemplate===template.id||undefined}><summary>Quick edit</summary><div>
                  <p>{template.description}</p>
                  <small>{template.useCases[0]}</small>
                  <div className="catalogue-edit-actions">
                  {sites === null ? (
                    <div role="alert" className="customer-catalogue-note"><p>We couldn&apos;t check your existing websites. Refresh before creating another website.</p><Link className="secondary-button" href={galleryReturnTo}>Refresh website status</Link></div>
                  ) : existingSites.length && !designFor(template.id)?.multiple ? (
                    <div className="customer-template-existing-sites" aria-label="Existing websites using this template" style={{ display: "grid", gap: 10, marginTop: 12 }}>
                      {existingSites.map((site) => <div className="customer-template-existing-site" key={site.id}>
                        <div className="customer-template-existing-site-copy" style={{ display: "grid", gap: 4 }}><strong>{site.name}</strong><span>{getTemplateGallerySiteLifecycleLabel(site)}</span></div>
                        <div className="customer-template-existing-actions">
                          {site.deletion ? <Link className="secondary-button" href="/dashboard">Review in My Sites</Link> : <>
                            <Link className="primary-button" href={"/dashboard/sites/" + encodeURIComponent(site.id) + "/edit"}>Edit website</Link>
                            {designFor(template.id)?.inbox !== "" && <Link className="secondary-button" href={"/dashboard/enquiries?site=" + encodeURIComponent(site.id)}>Open dashboard</Link>}
                          </>}
                        </div>
                      </div>)}
                    </div>
                  ) : canCreateTemplate(templatePackage.manifest, templateVersions) ? (
                    <CreateSiteDialog templateId={template.id} templateName={template.name} accountScope={user.id} nextPath={galleryReturnTo} initialName={draftTemplate === template.id ? draftName : undefined} />
                  ) : <div role="status" className="customer-catalogue-note"><p>We couldn&apos;t confirm that this version is available for editing. <Link href={galleryReturnTo}>Check again</Link></p></div>}

                  </div>
                  <p className="customer-template-trial-state" aria-live="polite">{existingSites.length ? existingSites.length + (existingSites.length === 1 ? " website already created" : " websites already created") + " · " : ""}{trialStateLabel}</p>
                  {designFor(template.id)?.trial !== false && sites !== null && trialStatus === "unavailable" ? <p className="customer-catalogue-note"><Link href={galleryReturnTo}>Refresh trial eligibility</Link></p> : null}
                  <p className="customer-catalogue-note">One-time purchase · no automatic renewal.</p>
                  </div></details>                  <Link className="bm-preview" href={"/templates/" + template.slug + "?" + new URLSearchParams({
                    returnTo: galleryReturnTo,
                    ...(draftName ? { draftName } : {}),
                    ...(draftTemplate ? { draftTemplate } : {}),
                  }).toString()}>Preview design →</Link></div>
                  {(() => {
                    const templatePlans = plans.filter((plan) => plan.templateId === template.id);
                    const startingPlan = templatePlans.sort((a, b) => a.priceInr - b.priceInr)[0] ?? null;
                    return <p className="bm-price">{startingPlan?"From ₹"+startingPlan.priceInr.toLocaleString("en-IN")+" · "+formatPlanDuration(startingPlan.durationDays):"Pricing unavailable"}</p>
                  })()}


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
      <p className="customer-catalogue-footnote">Previewing a design won&apos;t create a website or save a draft.</p>
        <div className="customer-catalogue-promise" aria-label="BringMyWeb pricing model">
          <span><strong>1 · Preview</strong><small>Explore the design</small></span>
          <span><strong>2 · Edit free</strong><small>Add your details</small></span>
          <span><strong>3 · Publish</strong><small>Choose a plan or eligible trial</small></span>
        </div>
        </main>
      </div>
    </div>
  );
}
