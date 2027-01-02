import { Suspense } from "react";
import {effectiveListingPlans} from "@/features/designs/listing-prices";
import {Related} from "@/features/designs/related";
import {topicFor,topicLabel,topics} from "@/features/designs/categories";
import Link from "next/link";
import { notFound } from "next/navigation";
import { designs } from "@/server/templates/studio";
import { createClient } from "@/lib/supabase/server";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { listSitesForUser } from "@/server/sites/list-sites";
import {
  listAvailableTemplateVersions,
  canCreateTemplate,
} from "@/server/templates/customer-template-availability";
import { designFor, instantPackage } from "@/features/templates/instant/model";
import { packageLayouts, seed } from "@/features/designs/package";
import { inspectLayout } from "@/features/designs/layout";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import CreateSiteDialog from "@/features/templates/create-site-dialog";
import { ThemeControl } from "@/features/theme/theme-control";
import { formatPlanDuration } from "@/features/billing/format-plan-duration";
import "../../launch.css";
export const dynamic = "force-dynamic";
export default async function DesignDetail({
  params,searchParams,
}: {
  searchParams:Promise<{returnTo?:string;draftName?:string;draftTemplate?:string}>;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) notFound();
  const path = "/templates/design/" + id;
  const { data: { user } } = await (await createClient()).auth.getUser();
  const [row] = await designs(false, id);
  if (!row || !row.listed || row.archived) notFound();
  const p = row.package,
    base = designFor(p.base)!;
  const [versions, plans, sites] = await Promise.all([
    user ? listAvailableTemplateVersions() : [],
    listPublicCommercialPlans().catch(() => []),
    user ? listSitesForUser(user.id) : [],
  ]);
  const existing =
    !base.multiple && sites.find((site) => site.templateId === base.id);
  const prices = effectiveListingPlans(plans.filter((plan) => plan.templateId === base.id),row.price_overrides,row.custom_durations);
  const topic=topicFor(p.base,p.topic,!!p.menu)
  const detailParams=await searchParams;
  const back=detailParams.returnTo;
  const gallery=typeof back==="string"&&back.startsWith("/templates?")?back:"/templates"
  const pages = packageLayouts(p).map(page => inspectLayout(page.layout));
  const textCount = pages.reduce((sum,page)=>sum+page.fields.length,0);
  const photos = pages.reduce((sum,page)=>sum+page.covers+page.photos.length,0);
  const forms = pages.flatMap(page=>page.formSlots).filter(slot=>slot.tag!=="menu").length;
  const features = [
    pages.length && (pages.length===1 ? "1 page" : pages.length+" pages"),
    textCount && textCount+" editable text "+(textCount===1?"block":"blocks"),
    photos && photos+" photo "+(photos===1?"slot":"slots"),
    p.colorPalettes?.length && p.colorPalettes.length+" colour palettes",
    p.menu && "Menu, prices and WhatsApp cart",
    forms && (p.base==="digital-invitation" && !p.forms ? "Guest responses" : forms+" enquiry "+(forms===1?"form":"forms")),
    forms && p.forms && "Private response inbox",
    p.profile && "Profile photo, sections and layout",
  ].filter((feature):feature is string=>typeof feature==="string");
  const formatPrice=(price:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(price);
  const startingPlan=prices.slice().sort((a,b)=>a.priceInr-b.priceInr)[0] ?? null;
  const startingPrice=startingPlan?.priceInr ?? null;
  const loginReturn = path + "?" + new URLSearchParams({ returnTo: gallery,
    ...(typeof detailParams.draftName === "string" ? {draftName: detailParams.draftName.slice(0,80)} : {}),
    ...(detailParams.draftTemplate === "studio_" + id ? {draftTemplate: detailParams.draftTemplate} : {}),
  });
  const editAction = !user ? <Link className="primary-button" href={"/login?next=" + encodeURIComponent(loginReturn)}>Sign in to edit</Link> : existing ? (
          <Link
            className="secondary-button"
            href={"/dashboard/sites/" + existing.id + "/edit"}
          >
            Open existing website
          </Link>
        ) : canCreateTemplate(instantPackage(base).manifest, versions) ? (
          <CreateSiteDialog
            templateId={"studio_" + id}
            templateName={p.name}
            accountScope={user.id}
            nextPath={path}
            initialName={detailParams.draftTemplate === "studio_" + id && typeof detailParams.draftName === "string" ? detailParams.draftName.slice(0, 80) : undefined}
          />
        ) : (
          <p>Creation temporarily unavailable</p>
        );
  return (
    <main className="bm-detail">
      <div className="bm-detail-nav"><Link className="bm-detail-back" href={gallery}>← All templates</Link><ThemeControl /></div>
      <header>
        <Link className="bm-eyebrow" href={"/templates?category="+topics[topic][0]}>{topicLabel(topic)}</Link>
        {row.gallery_badge&&<strong> · {row.gallery_badge}</strong>}<h1>{p.name}</h1>
        <p>{p.description}</p><div className="bm-detail-meta">{row.author_name?.trim() ? <span>By {row.author_name}</span> : null}{startingPlan&&<span>From {formatPrice(startingPlan.priceInr)} · {formatPlanDuration(startingPlan.durationDays)}</span>}<span>Free to customize</span><a href="#bm-publishing-title">Compare plans ↓</a></div>
      </header>
      <div className="bm-preview-heading">
        <h2>Live preview</h2>
        <span>Try the layout on different screens. Preview actions won’t send orders or enquiries.</span>
      </div>
      <TemplatePreviewFrame templateId={base.id} document={seed(p)} startExpanded={!detailParams.draftTemplate}
        editAction={editAction}
        planSummary={startingPlan ? "Publish from " + formatPrice(startingPlan.priceInr) + " · " + formatPlanDuration(startingPlan.durationDays) : "See publishing details"} />
      <section className="bm-feature-list">
        <h2>What you can customize</h2>
        <ul>{features.map((feature,i)=>
          <li key={i}>{feature}</li>)}</ul>
      </section>
      <section className="bm-pricing-detail" aria-labelledby="bm-publishing-title">
        <h2 id="bm-publishing-title">Publishing plans</h2>
        <p>Choose how long your website stays online. Customize and preview for free.</p>
        {prices.length?<div className="bm-plan-grid">{prices.map(plan=><article className="bm-plan-card" key={plan.durationDays}><span>{plan.durationDays} days</span><strong>{formatPrice(plan.priceInr)}</strong><small>One-time payment</small><ul><li>{plan.limits.storageMb} MB storage</li><li>Shareable website link</li><li>Republish while active</li></ul></article>)}</div>:<p role="status">Prices are temporarily unavailable.</p>}
        <p className="bm-plan-note">{base.trial?"Trial eligibility is checked on your account.":"Publishing requires a paid plan."} No automatic renewal.</p>
      </section>
      <section className="bm-detail-info"><h2>Template information</h2>
        <details><summary>Usage and publishing</summary><p>Each published website requires its own eligible publishing access. The price covers the selected hosting period; it is not a purchase of downloadable source code or third-party asset rights.</p></details>
        <details><summary>Support and FAQ</summary><p>Preview the template before purchasing. You can change its content, photos and supported design settings in My Sites. Publishing access does not renew automatically. Review the account billing information before payment. <Link href="/support">Get help</Link></p></details>
      </section>
      <Suspense fallback={null}>
        <Related topic={topic} path={path} />
      </Suspense>
      <footer className="bm-detail-purchase">
        <div><strong>{startingPrice!==null?"From "+formatPrice(startingPrice):"Free to customize"}</strong><small>{existing?"You already have a site in this template family.":startingPrice===null?"Check plan availability before publishing.":"Pay only when ready to publish."}</small></div>
        {editAction}
      </footer>
    </main>
  );
}
