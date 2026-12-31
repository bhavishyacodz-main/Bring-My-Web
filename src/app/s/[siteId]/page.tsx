import { visibleAcademyDocument } from "@/features/templates/classlink/model";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PublishedTemplateRenderer from "@/features/templates/published-template-renderer";
import { getPublicSiteAssetUrls, getPublicSitePublication } from "@/server/sites/public-site";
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
  const canonicalPath = "/s/" + encodeURIComponent(publication.publicSlug);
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
    ...(["tpl_birthday_surprise_v1","tpl_digital_invitation_v1","tpl_marriage_biodata_v1","tpl_interactive_resume_v1"].includes(publication.templateId) ? {robots:{index:false,follow:false}} : {}),
    referrer: "no-referrer",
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
  let gymProfile: { gym_name: string; location: string } | null = null;
  if (publication.templateId === "tpl_gym_membership_manager_v1") {
    const supabase = await createClient();
    const [plansResult, profileResult] = await Promise.all([
      supabase.rpc("gym_get_public_membership_plans", { p_site_id: publication.siteId }),
      supabase.rpc("gym_get_public_profile", { p_site_id: publication.siteId }),
    ]);
    if (!plansResult.error && Array.isArray(plansResult.data)) membershipPlans = plansResult.data;
    else membershipPlansStatus = "unavailable";
    const profileRow = Array.isArray(profileResult.data) ? profileResult.data[0] : profileResult.data;
    if (!profileResult.error && profileRow && typeof profileRow.gym_name === "string") {
      gymProfile = {
        gym_name: profileRow.gym_name,
        location: typeof profileRow.location === "string" ? profileRow.location : "",
      };
    }
  }

  let appOrigin: string | null = null;
  try {
    appOrigin = getAppOrigin();
  } catch {
    // Structured data remains useful without an absolute URL.
  }
  const structuredType = publication.templateId === "tpl_gym_membership_manager_v1"
    ? "HealthClub"
    : publication.templateId === "tpl_skillbridge_education_v1"
      ? "EducationalOrganization"
      : "ProfessionalService";
  const structuredData = {
    "@context": "https://schema.org",
    "@type": structuredType,
    name: gymProfile?.gym_name ?? publication.document.site.title,
    description: publication.document.site.description,
    ...(appOrigin ? { url: new URL("/s/" + encodeURIComponent(publication.publicSlug), appOrigin).toString() } : {}),
    ...(gymProfile?.location ? {
      address: { "@type": "PostalAddress", addressLocality: gymProfile.location },
    } : {}),
  };
  const structuredDataJson = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  const assetUrls = await getPublicSiteAssetUrls(publication.siteId, publication.assetIds);

  return (
    <div className="published-site-shell" data-site-id={publication.siteId} data-publication-version={publication.publicationVersion}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredDataJson }} />
      <PublishedTemplateRenderer
        siteId={publication.siteId}
        publicBase={"/s/" + encodeURIComponent(publication.publicSlug)}
        templateId={publication.templateId}
        document={visibleAcademyDocument(publication.templateId, publication.document)}
        assetUrls={assetUrls}
        membershipPlans={membershipPlans}
        membershipPlansStatus={membershipPlansStatus}
      />
    </div>
  );
}
