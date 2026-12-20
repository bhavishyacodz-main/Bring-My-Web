import "server-only";

import { createClient } from "@/lib/supabase/server";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { getSiteDraftForUser } from "./get-site-draft";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SitePublicationReadiness = {
  siteId: string;
  name: string;
  slug: string;
  status: "draft";
  canPublish: false;
  publicationEnabled: false;
  checks: {
    savedDraftValid: true;
    mediaReferencesValid: boolean;
  };
  blockers: string[];
};

/**
 * Read-only publication preflight. It deliberately cannot publish or mutate a site:
 * the current database contract is draft-only and has no immutable publication snapshot.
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

  let mediaReferencesValid = assetIds.every((id) => UUID_PATTERN.test(id));
  if (mediaReferencesValid && assetIds.length > 0) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("site_assets")
      .select("id")
      .eq("site_id", siteId)
      .eq("owner_id", userId)
      .in("id", assetIds);

    if (error) throw new Error("The website media references could not be verified.");
    mediaReferencesValid = Array.isArray(data) && data.length === assetIds.length;
  }

  const blockers: string[] = [];
  if (!mediaReferencesValid) {
    blockers.push("One or more draft images are missing or do not belong to this website.");
  }
  blockers.push("Publishing remains disabled until the publication schema is deployed and secure public-site serving is implemented.");

  return {
    siteId: draft.id,
    name: draft.name,
    slug: draft.slug,
    status: "draft",
    canPublish: false,
    publicationEnabled: false,
    checks: {
      savedDraftValid: true,
      mediaReferencesValid,
    },
    blockers,
  };
}
