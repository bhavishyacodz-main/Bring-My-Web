import "server-only";
import { designFor } from "@/features/templates/instant/model";

import { createClient } from "@/lib/supabase/server";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { getSiteDraftForUser } from "./get-site-draft";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PublicationBlockerCode = "MEDIA_REFERENCES_INVALID" | "PUBLICATION_SCHEMA_UNAVAILABLE" | "PUBLISHING_ENTITLEMENT_REQUIRED";

export type SitePublicationReadiness = {
  siteId: string;
  templateId: string;
  draftRevision: number;
  name: string;
  slug: string;
  status: "draft" | "published";
  canPublish: boolean;
  publicationEnabled: boolean;
  publishingEntitled: boolean;
  complimentaryPublishing: boolean;
  trialEligible: boolean;
  trialUsed: boolean;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
  entitlementSource: string | null;
  entitlementExpiresAt: string | null;
  currentPublicationVersion: number | null;
  publicSlug: string | null;
  publicSiteAvailable: boolean;
  checks: {
    savedDraftValid: true;
    mediaReferencesValid: boolean;
    publicationSchemaAvailable: boolean;
  };
  blockers: string[];
  blockerCodes: PublicationBlockerCode[];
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
  let complimentaryPublishing = false;
  let trialEligible = false;
  let trialUsed = false;
  let trialStartedAt: string | null = null;
  let trialExpiresAt: string | null = null;
  let entitlementSource: string | null = null;
  let entitlementExpiresAt: string | null = null;
  let publicSlug: string | null = null;
  let publicSiteAvailable = false;
  let siteResult = await supabase
    .from("sites")
    .select("published_version, public_slug, custom_public_slug")
    .eq("id", siteId)
    .eq("user_id", userId)
    .maybeSingle();
  if (siteResult.error && ["42703", "PGRST204"].includes(siteResult.error.code)) {
    siteResult = await supabase.from("sites").select("published_version, public_slug")
      .eq("id", siteId).eq("user_id", userId).maybeSingle();
  }
  const { data: site, error: siteError } = siteResult;
  const configured = site?.custom_public_slug ?? site?.public_slug;
  if (!siteError && typeof configured === "string" && configured.length <= 160 &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(configured)) publicSlug = configured;

  const publishedVersion = site?.published_version === null || site?.published_version === undefined ? null : Number(site.published_version);
  if (!siteError && site &&
      (publishedVersion === null ||
        (Number.isSafeInteger(publishedVersion) && publishedVersion > 0))) {
    const { error: publicationError } = await supabase
      .from("site_publications")
      .select("publication_version")
      .eq("site_id", siteId)
      .limit(1);
    // Use the same gated lookup as the public website. This returns the
    // current canonical address without requiring the new nullable column on
    // an older database. Only fall back if the identifier RPC is missing.
    let snapshot = await supabase.rpc("get_public_site_snapshot_by_identifier", { p_identifier: siteId });
    if (snapshot.error && ["PGRST202", "42883"].includes(snapshot.error.code)) {
      snapshot = await supabase.rpc("get_public_site_snapshot", { p_site_id: siteId });
    }
    const snapshotRpcError = snapshot.error;
    const publicRow = Array.isArray(snapshot.data) ? snapshot.data[0] : null;
    if (!snapshotRpcError && publishedVersion !== null && publicRow?.site_id === siteId.toLowerCase() &&
        Number(publicRow.publication_version) === publishedVersion) {
      publicSiteAvailable = true;
      publicSlug = typeof publicRow.public_slug === "string" && publicRow.public_slug.length <= 160 &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(publicRow.public_slug) ? publicRow.public_slug : siteId.toLowerCase();
    }
    const { data: entitlementRows, error: entitlementError } = await supabase.rpc(
      "get_my_site_publication_entitlement",
      { p_site_id: siteId },
    );
    const entitlement = Array.isArray(entitlementRows) ? entitlementRows[0] : null;
    const requiredEntitlementFields = [
      "entitled",
      "expires_at",
      "trial_eligible",
      "trial_used",
      "trial_started_at",
      "trial_expires_at",
      "entitlement_source",
      "total_expires_at",
      "next_starts_at",
      "next_expires_at",
      "upcoming_entitlement_count",
    ] as const;
    const entitlementContractAvailable = !entitlementError &&
      Boolean(entitlement && typeof entitlement === "object" &&
        requiredEntitlementFields.every((field) =>
          Object.prototype.hasOwnProperty.call(entitlement, field)));
    publicationSchemaAvailable = !publicationError && !snapshotRpcError && entitlementContractAvailable;
    if (entitlementContractAvailable && entitlement && typeof entitlement === "object") {
      const value = entitlement as { entitled?: unknown; expires_at?: unknown; trial_eligible?: unknown; trial_used?: unknown; trial_started_at?: unknown; trial_expires_at?: unknown; entitlement_source?: unknown };
      publishingEntitled = value.entitled === true;
      // Permanent account overrides are represented by an active entitlement
      // with no expiry. Paid and trial entitlements have explicit expiry dates.
      complimentaryPublishing = publishingEntitled && value.expires_at === null;
      entitlementExpiresAt = typeof value.expires_at === "string" ? value.expires_at : null;
      trialEligible = value.trial_eligible === true;
      trialUsed = value.trial_used === true;
      trialStartedAt = typeof value.trial_started_at === "string" ? value.trial_started_at : null;
      trialExpiresAt = typeof value.trial_expires_at === "string" ? value.trial_expires_at : null;
      entitlementSource = typeof value.entitlement_source === "string" ? value.entitlement_source : null;
    }
  }

  let mediaReferencesValid = assetIds.every((id) => UUID_PATTERN.test(id));
  if (mediaReferencesValid && assetIds.length > 0) {
    const { data, error } = await supabase.rpc("site_media_references_available", {
      p_site_id: siteId,
      p_asset_ids: assetIds,
    });
    mediaReferencesValid = !error && data === true;
  }

  const blockers: string[] = [];
  const blockerCodes: PublicationBlockerCode[] = [];
  if (!mediaReferencesValid) {
    blockerCodes.push("MEDIA_REFERENCES_INVALID");
    blockers.push("One or more draft images are missing, inaccessible or do not belong to this website.");
  }
  if (!publicationSchemaAvailable) {
    blockerCodes.push("PUBLICATION_SCHEMA_UNAVAILABLE");
    blockers.push("Publishing remains disabled until the publication and entitlement database contracts are deployed.");
  } else if (!publishingEntitled && !trialEligible) {
    blockerCodes.push("PUBLISHING_ENTITLEMENT_REQUIRED");
    blockers.push(publishedVersion === null
      ? trialUsed
        ? "Your free trial for this template has already been used. Choose a paid publishing plan to publish this website."
        : publicationSchemaAvailable
          ? designFor(draft.templateId)?.trial === false ? "Choose a paid plan to publish this website. Private previews are free." : "This template was previously published on this account without activating a free trial. Continue with a paid plan."
          : "Choose a publishing plan or request owner-approved complimentary access before publishing this website."
      : trialUsed
        ? "Your free trial has expired. Your website and data are safe. Choose a paid plan to publish again."
        : publishedVersion !== null
          ? "Publishing access has expired. Renew publishing access before publishing or restoring this website."
          : "This website was previously published without activating its free trial. Your website and data are safe; choose a paid plan to publish again.");
  }

  return {
    siteId: draft.id,
    templateId: draft.templateId,
    draftRevision: draft.revision,
    name: draft.name,
    slug: draft.slug,
    status: publishedVersion !== null && Number.isSafeInteger(publishedVersion) && publishedVersion > 0 ? "published" : "draft",
    canPublish: publicationSchemaAvailable && mediaReferencesValid && (publishingEntitled || trialEligible),
    publicationEnabled: publicationSchemaAvailable,
    publishingEntitled,
    complimentaryPublishing,
    trialEligible,
    trialUsed,
    trialStartedAt,
    trialExpiresAt,
    entitlementSource,
    entitlementExpiresAt,
    currentPublicationVersion: publicationSchemaAvailable && publishedVersion !== null && Number.isSafeInteger(publishedVersion) && publishedVersion > 0 ? publishedVersion : null,
    publicSlug,
    publicSiteAvailable: publicationSchemaAvailable && publishingEntitled && publicSiteAvailable,
    checks: {
      savedDraftValid: true,
      mediaReferencesValid,
      publicationSchemaAvailable,
    },
    blockers,
    blockerCodes,
  };
}
