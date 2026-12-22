import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PublishedTemplateRenderer from "@/features/templates/published-template-renderer";
import { getPublicSitePublication } from "@/server/sites/public-site";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PageProps = { params: Promise<{ siteId: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { siteId } = await params;
  const publication = await getPublicSitePublication(siteId);
  if (!publication) return { title: "Website unavailable", robots: { index: false, follow: false } };
  const hero = publication.document.sections.find((section) => section.type === "hero" && section.enabled);
  const heroImageAssetId = hero?.props.heroImageAssetId;
  const hasApprovedHeroImage = typeof heroImageAssetId === "string" && publication.assetIds.includes(heroImageAssetId);
  const imageUrl = hasApprovedHeroImage
    ? "/api/public/sites/" + encodeURIComponent(publication.siteId) + "/assets/" + encodeURIComponent(heroImageAssetId)
    : undefined;
  return {
    title: { absolute: publication.document.site.title },
    description: publication.document.site.description,
    alternates: { canonical: "/s/" + encodeURIComponent(publication.siteId) },
    openGraph: {
      title: publication.document.site.title,
      description: publication.document.site.description,
      type: "website",
      ...(imageUrl ? { images: [{ url: imageUrl }] } : {}),
    },
  };
}

export default async function PublicSitePage({ params }: PageProps) {
  const { siteId } = await params;
  const publication = await getPublicSitePublication(siteId);
  if (!publication) notFound();

  const assetUrls = Object.fromEntries(publication.assetIds.map((assetId) => [
    assetId,
    "/api/public/sites/" + encodeURIComponent(publication.siteId) + "/assets/" + encodeURIComponent(assetId),
  ]));

  return (
    <div className="published-site-shell" data-publication-version={publication.publicationVersion}>
      <PublishedTemplateRenderer
        siteId={publication.siteId}
        templateId={publication.templateId}
        document={publication.document}
        assetUrls={assetUrls}
      />
    </div>
  );
}
