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
  const prices = plans.filter((plan) => plan.templateId === base.id);
  const topic=topicFor(p.base,p.topic,!!p.menu)
  const back=(await searchParams).returnTo;
  const gallery=typeof back==="string"&&back.startsWith("/templates?")?back:"/templates"
  const info = p.layout ? inspectLayout(p.layout) : null;
  return (
    <main className="bm-detail">
      <Link href={gallery}>← Template Gallery</Link>
      <header>
        <Link className="bm-eyebrow" href={"/templates?category="+topics[topic][0]}>{topicLabel(topic)}</Link>
        <h1>{p.name}</h1>
        <p>{p.description}</p>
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
        <h2>Publishing plans</h2>
        <p>
          {prices
            .map((t) => "₹" + t.priceInr + " for " + t.durationDays + " days")
            .join(" · ") || "Prices unavailable"}
        </p>
        <p>
          Editing is free.{" "}
          {base.trial
            ? "Trial eligibility is checked on your account."
            : "Publishing requires a paid plan."}{" "}
          No automatic renewal.
        </p>
      </section>
      <Related topic={topic} path={path}/>
      <footer>
        {existing ? (
          <Link
            className="secondary-button"
            href={"/dashboard/sites/" + existing.id + "/edit"}
          >
            Open existing {base.name} site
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
