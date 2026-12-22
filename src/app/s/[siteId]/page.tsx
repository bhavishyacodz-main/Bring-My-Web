import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PublishedTemplateRenderer from "@/features/templates/published-template-renderer";
import { getPublicSitePublication } from "@/server/sites/public-site";
import { getAppOrigin } from "@/server/auth/app-url";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PageProps = { params: Promise<{ siteId: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { siteId } = await params;
  const publication = await getPublicSitePublication(siteId);
  if (!publication) return { title: "Website unavailable", robots: { index: false, follow: false } };
  let appOrigin: string | null = null;
  try {
    appOrigin = getAppOrigin();
  } catch {
    // Keep local preview metadata usable when APP_URL is not configured.
  }
  const canonicalPath = "/s/" + encodeURIComponent(publication.siteId);
  const canonicalUrl = appOrigin ? new URL(canonicalPath, appOrigin).toString() : canonicalPath;
  const hero = publication.document.sections.find((section) => section.type === "hero" && section.enabled);
  const header = publication.document.sections.find((section) => section.type === "header" && section.enabled);
  const heroImageAssetId = hero?.props.heroImageAssetId;
  const logoAssetId = header?.props.logoAssetId;
  const preferredAssetId = typeof heroImageAssetId === "string" && publication.assetIds.includes(heroImageAssetId)
    ? heroImageAssetId
    : typeof logoAssetId === "string" && publication.assetIds.includes(logoAssetId)
      ? logoAssetId
      : null;
  const imagePath = preferredAssetId
    ? "/api/public/sites/" + encodeURIComponent(publication.siteId) + "/assets/" + encodeURIComponent(preferredAssetId)
    : undefined;
  const imageUrl = imagePath
    ? appOrigin ? new URL(imagePath, appOrigin).toString() : imagePath
    : undefined;
  return {
    title: { absolute: publication.document.site.title },
    description: publication.document.site.description,
    alternates: canonicalUrl ? { canonical: canonicalUrl } : undefined,
    openGraph: {
      title: publication.document.site.title,
      description: publication.document.site.description,
      type: "website",
      url: canonicalUrl,
      images: imageUrl ? [{ url: imageUrl, alt: publication.document.site.title }] : undefined,
    },
    twitter: imageUrl
      ? { card: "summary_large_image", images: [imageUrl] }
      : { card: "summary" },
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
