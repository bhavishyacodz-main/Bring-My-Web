import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PublishedTemplateRenderer from "@/features/templates/published-template-renderer";
import { getPublicSitePublication } from "@/server/sites/public-site";
import { getAppOrigin } from "@/server/auth/app-url";
import { createClient } from "@/lib/supabase/server";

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
  const canonicalUrl = appOrigin ? new URL(canonicalPath, appOrigin).toString() : undefined;
  const hero = publication.document.sections.find((section) => section.type === "hero" && section.enabled);
  const heroImageAssetId = hero?.props.heroImageAssetId;
  const approvedHeroAssetId = typeof heroImageAssetId === "string" && publication.assetIds.includes(heroImageAssetId)
    ? heroImageAssetId
    : null;
  const imagePath = approvedHeroAssetId
    ? "/api/public/sites/" + encodeURIComponent(publication.siteId) + "/assets/" + encodeURIComponent(approvedHeroAssetId)
    : undefined;
  // Social metadata must use absolute URLs. If the deployment origin is
  // unavailable, omit the image rather than emitting a relative URL.
  const imageUrl = imagePath && appOrigin
    ? new URL(imagePath, appOrigin).toString()
    : undefined;
  return {
    title: { absolute: publication.document.site.title },
    description: publication.document.site.description,
    alternates: canonicalUrl ? { canonical: canonicalUrl } : undefined,
    openGraph: {
      title: publication.document.site.title,
      description: publication.document.site.description,
      type: "website",
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      ...(imageUrl ? { images: [{ url: imageUrl, alt: publication.document.site.title }] } : {}),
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

  let membershipPlans: Array<{ id: string; name: string; duration_months: number; price_inr: number }> = [];
  let membershipPlansStatus: "loaded" | "unavailable" = "loaded";
  if (publication.templateId === "tpl_gym_membership_manager_v1") {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("gym_get_public_membership_plans", { p_site_id: publication.siteId });
    if (!error && Array.isArray(data)) membershipPlans = data;
    else membershipPlansStatus = "unavailable";
  }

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
        membershipPlans={membershipPlans}
        membershipPlansStatus={membershipPlansStatus}
      />
    </div>
  );
}
