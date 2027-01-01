import {effectiveListingPlans} from "@/features/designs/listing-prices";
import {Related} from "@/features/designs/related";
import {topicFor,topicLabel,topics} from "@/features/designs/categories";
import Link from "next/link";
import { notFound } from "next/navigation";
import { designs } from "@/server/templates/studio";
import { requireUser } from "@/server/auth/require-user";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { listSitesForUser } from "@/server/sites/list-sites";
import {
  listAvailableTemplateVersions,
  canCreateTemplate,
} from "@/server/templates/customer-template-availability";
import { designFor, instantPackage } from "@/features/templates/instant/model";
import { seed } from "@/features/designs/package";
import { inspectLayout } from "@/features/designs/layout";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import CreateSiteDialog from "@/features/templates/create-site-dialog";
import "../../launch.css";
export const dynamic = "force-dynamic";
export default async function DesignDetail({
  params,searchParams,
}: {
  searchParams:Promise<{returnTo?:string}>;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) notFound();
  const path = "/templates/design/" + id;
  const user = await requireUser(path);
  const [row] = await designs(false, id);
  if (!row) notFound();
  const p = row.package,
    base = designFor(p.base)!;
  const [versions, plans, sites] = await Promise.all([
    listAvailableTemplateVersions(),
    listPublicCommercialPlans().catch(() => []),
    listSitesForUser(user.id),
  ]);
  const existing =
    !base.multiple && sites.find((site) => site.templateId === base.id);
  const prices = effectiveListingPlans(plans.filter((plan) => plan.templateId === base.id),row.price_overrides,row.custom_durations);
  const topic=topicFor(p.base,p.topic,!!p.menu)
  const back=(await searchParams).returnTo;
  const gallery=typeof back==="string"&&back.startsWith("/templates?")?back:"/templates"
  const info = p.layout ? inspectLayout(p.layout) : null;
  const formatPrice=(price:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(price);
  const startingPrice=prices.length?Math.min(...prices.map(plan=>plan.priceInr)):null;
  return (
    <main className="bm-detail">
      <Link className="bm-detail-back" href={gallery}>← All templates</Link>
      <header>
        <Link className="bm-eyebrow" href={"/templates?category="+topics[topic][0]}>{topicLabel(topic)}</Link>
        {row.gallery_badge&&<strong> · {row.gallery_badge}</strong>}<h1>{p.name}</h1>
        <p>{p.description}</p><div className="bm-detail-meta"><span>By {row.author_name}</span>{startingPrice!==null&&<span>From {formatPrice(startingPrice)}</span>}<span>Free to customize</span><a href="#bm-publishing-title">Compare plans ↓</a></div>
      </header>
      <TemplatePreviewFrame templateId={base.id} document={seed(p)} />
      <section>
        <h2>What you can customize</h2>
        <p>
          {info
            ? info.fields.length +
              " text fields" +
              (info.covers ? ", a cover photo" : "") +
              (p.menu
                ? " and a WhatsApp cart"
                : info.forms
                  ? " and a " +
                    (base.slug === "digital-invitation"
                      ? "guest list"
                      : "registration inbox")
                  : "")
            : p.menu
              ? "Menu items, prices, availability, WhatsApp number and ordering options"
              : p.profile
                ? "Layout, colours, sections, spacing and profile photo"
                : p.labels.join(" · ")}
        </p>
      </section>
      <section className="bm-pricing-detail" aria-labelledby="bm-publishing-title">
        <h2 id="bm-publishing-title">Publishing plans</h2>
        <p>Choose how long your website stays online. Customize and preview for free.</p>
        {prices.length?<div className="bm-plan-grid">{prices.map(plan=><article className="bm-plan-card" key={plan.durationDays}><span>{plan.durationDays>=90?Math.round(plan.durationDays/30)+" months · ":""}{plan.durationDays} days</span><strong>{formatPrice(plan.priceInr)}</strong><small>One-time payment</small><ul><li>{plan.limits.storageMb} MB storage</li><li>Shareable website link</li><li>Republish while active</li></ul></article>)}</div>:<p role="status">Prices are temporarily unavailable.</p>}
        <p className="bm-plan-note">{base.trial?"Trial eligibility is checked on your account.":"Publishing requires a paid plan."} No automatic renewal.</p>
      </section>
      <section className="bm-detail-info"><h2>Template information</h2>
        <details open><summary>Included features</summary><ul><li>Responsive preview and visual customization</li>{p.layout&&<li>{1+(p.pages?.length??0)} page(s) · editable text and image slots</li>}{p.menu&&<li>Interactive product menu and WhatsApp order requests</li>}{p.forms&&<li>{p.forms.length} inquiry form(s), private response inbox</li>}</ul></details>
        <details><summary>Usage and publishing</summary><p>Each published website requires its own eligible publishing access. The price covers the selected hosting period; it is not a purchase of downloadable source code or third-party asset rights.</p></details>
        <details><summary>Support and FAQ</summary><p>Preview the template before purchasing. You can change its content, photos and supported design settings in My Sites. Publishing access does not renew automatically. Review the account billing information before payment.</p></details>
      </section>
      <Related topic={topic} path={path}/>
      <footer className="bm-detail-purchase">
        <div><strong>{startingPrice!==null?"From "+formatPrice(startingPrice):"Customize free"}</strong><small>{existing?"You already have a site in this template family.":"Pay only when ready to publish."}</small></div>
        {existing ? (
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
          />
        ) : (
          <p>Creation temporarily unavailable</p>
        )}
      </footer>
    </main>
  );
}
