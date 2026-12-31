import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PublishedTemplateRenderer from "@/features/templates/published-template-renderer";
import { snapshot } from "@/features/designs/package";
import { designFor } from "@/features/templates/instant/model";
import {
  getPublicSiteAssetUrls,
  getPublicSitePublication,
} from "@/server/sites/public-site";
import { getAppOrigin } from "@/server/auth/app-url";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Props = { params: Promise<{ siteId: string; pageSlug: string }> };

async function loadPage({ params }: Props) {
  const { siteId, pageSlug } = await params;
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(pageSlug) || pageSlug === "home")
    return null;
  const publication = await getPublicSitePublication(siteId);
  if (!publication) return null;
  const design = designFor(publication.templateId);
  if (!design) return null;
  const spec = snapshot(publication.document, design.slug);
  const page = spec?.pages?.find((p) => p.slug === pageSlug);
  return page ? { publication, page } : null;
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const result = await loadPage(props);
  if (!result)
    return {
      title: "Website unavailable",
      robots: { index: false, follow: false },
    };
  const { publication, page } = result;
  const title = page.title + " | " + publication.document.site.title;
  const description = page.description || publication.document.site.description;
  let appOrigin: string | undefined;
  try {
    appOrigin = getAppOrigin();
  } catch {
    /* local metadata can omit absolute URLs */
  }
  const path =
    "/s/" +
    encodeURIComponent(publication.publicSlug) +
    "/" +
    encodeURIComponent(page.slug);
  const url = appOrigin ? new URL(path, appOrigin).toString() : undefined;
  return {
    ...(publication.templateId === "tpl_digital_invitation_v1"
      ? { robots: { index: false, follow: false } }
      : {}),
    title: { absolute: title },
    description,
    referrer: "no-referrer",
    alternates: url ? { canonical: url } : undefined,
    openGraph: { title, description, type: "website", ...(url ? { url } : {}) },
    twitter: { card: "summary", title, description },
  };
}
export default async function PublicSubpage(props: Props) {
  const result = await loadPage(props);
  if (!result) notFound();
  const { publication, page } = result;
  const assetUrls = await getPublicSiteAssetUrls(
    publication.siteId,
    publication.assetIds,
  );
  return (
    <div
      className="published-site-shell"
      data-site-id={publication.siteId}
      data-publication-version={publication.publicationVersion}
    >
      <PublishedTemplateRenderer
        siteId={publication.siteId}
        templateId={publication.templateId}
        document={publication.document}
        assetUrls={assetUrls}
        page={page.slug}
        publicBase={"/s/" + encodeURIComponent(publication.publicSlug)}
      />
    </div>
  );
}
