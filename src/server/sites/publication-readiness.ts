import "server-only";

import { createClient } from "@/lib/supabase/server";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { getSiteDraftForUser } from "./get-site-draft";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SitePublicationReadiness = {
  siteId: string;
  name: string;
  slug: string;
  status: "draft" | "published";
  canPublish: boolean;
  publicationEnabled: boolean;
  publishingEntitled: boolean;
  entitlementExpiresAt: string | null;
  currentPublicationVersion: number | null;
  checks: {
    savedDraftValid: true;
    mediaReferencesValid: boolean;
    publicationSchemaAvailable: boolean;
  };
  blockers: string[];
};

/**
 * Read-only publication preflight. Publishing is enabled only when the
 * immutable publication schema is deployed and every draft media reference
 * belongs to this site and its authenticated owner.
 */
export async function getSitePublicationReadiness(
  userId: string,
  siteId: string,
): Promise<SitePublicationReadiness | null> {
  if (!UUID_PATTERN.test(siteId)) return null;

  const draft = await getSiteDraftForUser(userId, siteId);
  if (!draft) return null;

  let assetIds: string[];
  try {
    assetIds = collectSiteAssetIds(draft.document);
  } catch {
    assetIds = ["__invalid_asset_reference_set__"];
  }

  const supabase = await createClient();
  let publicationSchemaAvailable = false;
  let publishingEntitled = false;
  let entitlementExpiresAt: string | null = null;
  const { data: site, error: siteError } = await supabase
    .from("sites")
    .select("published_version")
    .eq("id", siteId)
    .eq("user_id", userId)
    .maybeSingle();

  const publishedVersion = site?.published_version === null || site?.published_version === undefined ? null : Number(site.published_version);
  if (!siteError && site &&
      (publishedVersion === null ||
        (Number.isSafeInteger(publishedVersion) && publishedVersion > 0))) {
    const { error: publicationError } = await supabase
      .from("site_publications")
      .select("publication_version")
      .eq("site_id", siteId)
      .limit(1);
    const { error: snapshotRpcError } = await supabase.rpc("get_public_site_snapshot", { p_site_id: siteId });
    const { data: entitlements, error: entitlementError } = await supabase
      .from("site_publish_entitlements")
      .select("starts_at, expires_at")
      .eq("site_id", siteId)
      .order("expires_at", { ascending: false });
    publicationSchemaAvailable = !publicationError && !snapshotRpcError && !entitlementError;
    if (!entitlementError && Array.isArray(entitlements)) {
      const now = Date.now();
      const active = entitlements.find((item) => Date.parse(item.starts_at) <= now && Date.parse(item.expires_at) > now);
      publishingEntitled = Boolean(active) || (entitlements.length === 0 && publishedVersion === null);
      entitlementExpiresAt = active?.expires_at ?? null;
    }
  }

  let mediaReferencesValid = assetIds.every((id) => UUID_PATTERN.test(id));
  if (mediaReferencesValid && assetIds.length > 0) {
    const { data, error } = await supabase
      .from("site_assets")
      .select("id, object_path")
      .eq("site_id", siteId)
      .eq("owner_id", userId)
      .in("id", assetIds);

    if (error) throw new Error("The website media references could not be verified.");
    mediaReferencesValid = Array.isArray(data) && data.length === assetIds.length &&
      data.every((asset) => typeof asset.object_path === "string" && asset.object_path.length > 0);
    if (mediaReferencesValid && Array.isArray(data)) {
      const storageChecks = await Promise.all(data.map(async (asset) => {
        try {
          const { data: signed, error: storageError } = await supabase.storage
            .from("site-media")
            .createSignedUrl(asset.object_path, 60);
          return !storageError && typeof signed?.signedUrl === "string" && signed.signedUrl.length > 0;
        } catch {
          return false;
        }
      }));
      mediaReferencesValid = storageChecks.every(Boolean);
    }
  }

  const blockers: string[] = [];
  if (!mediaReferencesValid) {
    blockers.push("One or more draft images are missing, inaccessible or do not belong to this website.");
  }
  if (!publicationSchemaAvailable) {
    blockers.push("Publishing remains disabled until the publication and entitlement database contracts are deployed.");
  } else if (!publishingEntitled) {
    blockers.push("Publishing access has expired. Renew publishing access before publishing or restoring this website.");
  }

  return {
    siteId: draft.id,
    name: draft.name,
    slug: draft.slug,
    status: Number.isSafeInteger(publishedVersion) && publishedVersion > 0 ? "published" : "draft",
    canPublish: publicationSchemaAvailable && mediaReferencesValid && publishingEntitled,
    publicationEnabled: publicationSchemaAvailable,
    publishingEntitled,
    entitlementExpiresAt,
    currentPublicationVersion: publicationSchemaAvailable && publishedVersion !== null && Number.isSafeInteger(publishedVersion) && publishedVersion > 0 ? publishedVersion : null,
    checks: {
      savedDraftValid: true,
      mediaReferencesValid,
      publicationSchemaAvailable,
    },
    blockers,
  };
}
