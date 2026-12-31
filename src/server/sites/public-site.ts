import "server-only";

import { cache } from "react";

import { getTemplatePackage } from "@/features/templates/template-registry";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import type { SiteDocument } from "@/features/templates/template-types";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { createPublicSupabaseClient } from "./public-supabase-client";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PublicSitePublication = {
  siteId: string;
  publicSlug: string;
  slug: string;
  name: string;
  publicationVersion: number;
  templateId: string;
  templateVersion: string;
  contentSchemaVersion: number;
  document: SiteDocument;
  assetIds: string[];
};

export type PublicSiteAsset = {
  objectPath: string;
  mimeType: string;
  altText: string;
};

function firstRow(data: unknown): Record<string, unknown> | null {
  const row = Array.isArray(data) ? data[0] : data;
  return row && typeof row === "object" && !Array.isArray(row)
    ? row as Record<string, unknown>
    : null;
}

export const getPublicSitePublication = cache(async (siteId: string): Promise<PublicSitePublication | null> => {
  const identifier = siteId.trim().toLowerCase();
  const isUuid = UUID_PATTERN.test(identifier);
  const isPublicSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identifier) && identifier.length <= 160;
  if (!isUuid && !isPublicSlug) return null;

  const supabase = createPublicSupabaseClient();
  let { data, error } = await supabase.rpc("get_public_site_snapshot_by_identifier", { p_identifier: identifier });
  // Keep existing UUID links working while a deployment is being migrated.
  if (error && isUuid) {
    const fallback = await supabase.rpc("get_public_site_snapshot", { p_site_id: identifier });
    data = fallback.data;
    error = fallback.error;
  }
  if (error) throw new Error("The published website could not be loaded.");
  const row = firstRow(data);
  if (!row) return null;

  const canonicalSiteId = typeof row.site_id === "string" ? row.site_id.toLowerCase() : "";
  const publicSlug = typeof row.public_slug === "string" &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.public_slug)
    ? row.public_slug
    : canonicalSiteId;
  const publicationVersion = Number(row.publication_version);
  const contentSchemaVersion = Number(row.content_schema_version);
  if (typeof row.site_id !== "string" || row.site_id.toLowerCase() !== canonicalSiteId ||
      typeof row.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug) ||
      typeof row.name !== "string" || !row.name.trim() ||
      !Number.isSafeInteger(publicationVersion) || publicationVersion < 1 ||
      typeof row.template_id !== "string" || typeof row.template_version !== "string" ||
      !Number.isSafeInteger(contentSchemaVersion) || contentSchemaVersion < 1 ||
      !Array.isArray(row.asset_ids) || !row.asset_ids.every((id) => typeof id === "string" && UUID_PATTERN.test(id))) {
    throw new Error("The published website record is invalid.");
  }

  const template = getTemplatePackage(row.template_id);
  const compatibleHistoricalVersion = (row.template_id === "tpl_birthday_surprise_v1" && row.template_version === "1.0.0" && template?.manifest.version === "1.1.0" && contentSchemaVersion === 2) || ((row.template_id === "tpl_biostudio_v1" || row.template_id === "tpl_skillbridge_education_v1") &&
    row.template_version === "1.1.0" && template?.manifest.version === "1.1.1" && contentSchemaVersion === 2) ||
    (row.template_id === "tpl_gym_membership_manager_v1" &&
    ["1.0.0", "1.0.1"].includes(row.template_version) &&
    template?.manifest.version === "1.0.2" && contentSchemaVersion === 2);
  if (!template || template.manifest.publicationStatus !== "published" ||
      (template.manifest.version !== row.template_version && !compatibleHistoricalVersion) ||
      template.manifest.documentSchemaVersion !== contentSchemaVersion) return null;

  const validation = validateTemplateDocument(row.snapshot, template);
  if (!validation.valid) return null;

  let referencedAssetIds: string[];
  try {
    referencedAssetIds = collectSiteAssetIds(row.snapshot);
  } catch {
    return null;
  }
  const storedAssetIds = [...new Set(row.asset_ids as string[])].sort();
  const snapshotAssetIds = [...new Set(referencedAssetIds)].sort();
  if (storedAssetIds.some((id) => !UUID_PATTERN.test(id)) ||
      storedAssetIds.length !== snapshotAssetIds.length ||
      storedAssetIds.some((id, index) => id !== snapshotAssetIds[index])) return null;

  return {
    siteId: canonicalSiteId,
    publicSlug,
    slug: row.slug,
    name: row.name,
    publicationVersion,
    templateId: row.template_id,
    templateVersion: row.template_version,
    contentSchemaVersion,
    document: row.snapshot as SiteDocument,
    assetIds: storedAssetIds,
  };
});

export async function getPublicSiteAsset(siteId: string, assetId: string): Promise<PublicSiteAsset | null> {
  if (!UUID_PATTERN.test(siteId) || !UUID_PATTERN.test(assetId)) return null;
  const canonicalSiteId = siteId.toLowerCase();
  const canonicalAssetId = assetId.toLowerCase();
  const supabase = createPublicSupabaseClient();
  const { data, error } = await supabase.rpc("get_public_site_asset", {
    p_site_id: canonicalSiteId,
    p_asset_id: canonicalAssetId,
  });
  if (error) throw new Error("The published image could not be loaded.");
  const row = firstRow(data);
  if (!row || typeof row.object_path !== "string" ||
      !row.object_path.startsWith(canonicalSiteId + "/" + canonicalAssetId + "/") ||
      typeof row.mime_type !== "string" ||
      !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(row.mime_type) ||
      typeof row.alt_text !== "string") return null;
  return { objectPath: row.object_path, mimeType: row.mime_type, altText: row.alt_text };
}

const PUBLIC_SITE_ASSET_BATCH_LIMIT = 500;
const PUBLIC_SITE_ASSET_URL_TTL_SECONDS = 5 * 60;

function publicSiteAssetRouteUrl(siteId: string, assetId: string) {
  return "/api/public/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(assetId);
}

/**
 * Authorize the immutable publication's media manifest once, then sign all
 * approved private Storage objects in one request. If batching is unavailable,
 * retain the existing per-asset route as a safe compatibility fallback.
 */
export async function getPublicSiteAssetUrls(siteId: string, assetIds: string[]): Promise<Record<string, string>> {
  if (!UUID_PATTERN.test(siteId) || !Array.isArray(assetIds)) return {};
  const canonicalSiteId = siteId.toLowerCase();
  const uniqueAssetIds = [...new Set(assetIds
    .filter((id): id is string => typeof id === "string" && UUID_PATTERN.test(id))
    .map((id) => id.toLowerCase()))];
  if (!uniqueAssetIds.length) return {};

  const fallback = () => Object.fromEntries(
    uniqueAssetIds.map((assetId) => [assetId, publicSiteAssetRouteUrl(canonicalSiteId, assetId)]),
  );
  if (uniqueAssetIds.length > PUBLIC_SITE_ASSET_BATCH_LIMIT) return fallback();

  const supabase = createPublicSupabaseClient();
  const { data, error } = await supabase.rpc("get_public_site_assets", {
    p_site_id: canonicalSiteId,
    p_asset_ids: uniqueAssetIds,
  });
  if (error || !Array.isArray(data)) return fallback();

  const approved = data.filter((row): row is {
    asset_id: string; object_path: string; mime_type: string; alt_text: string;
  } => Boolean(row && typeof row === "object" &&
    typeof row.asset_id === "string" && uniqueAssetIds.includes(row.asset_id.toLowerCase()) &&
    typeof row.object_path === "string" &&
    row.object_path.startsWith(canonicalSiteId + "/" + row.asset_id.toLowerCase() + "/") &&
    ["image/jpeg", "image/png", "image/webp", "image/avif"].includes(row.mime_type) &&
    typeof row.alt_text === "string"));

  if (!approved.length) return {};
  const pathToAssetId = new Map(approved.map((row) => [row.object_path, row.asset_id.toLowerCase()]));
  const { data: signedRows, error: signingError } = await supabase.storage
    .from("site-media")
    .createSignedUrls(approved.map((row) => row.object_path), PUBLIC_SITE_ASSET_URL_TTL_SECONDS);
  if (signingError || !Array.isArray(signedRows)) return fallback();

  const urls: Record<string, string> = {};
  for (const signed of signedRows) {
    const assetId = typeof signed.path === "string" ? pathToAssetId.get(signed.path) : undefined;
    if (assetId && typeof signed.signedUrl === "string" && signed.signedUrl.length <= 4096) {
      urls[assetId] = signed.signedUrl;
    }
  }
  // A single failed object must not prevent the remaining published images
  // from rendering; the legacy route rechecks publication access per object.
  for (const row of approved) {
    const assetId = row.asset_id.toLowerCase();
    if (!urls[assetId]) urls[assetId] = publicSiteAssetRouteUrl(canonicalSiteId, assetId);
  }
  return urls;
}
