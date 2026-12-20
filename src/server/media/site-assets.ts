import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export const SITE_MEDIA_BUCKET = "site-media";
export const SITE_MEDIA_MAX_BYTES = 10 * 1024 * 1024;
export const SITE_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;
export type SiteMediaType = (typeof SITE_MEDIA_TYPES)[number];

export function detectImageType(bytes: Uint8Array): SiteMediaType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp" &&
      ["avif", "avis"].includes(String.fromCharCode(...bytes.slice(8, 12)))) return "image/avif";
  return null;
}

export function mediaObjectPath(siteId: string, assetId: string, mimeType: SiteMediaType) {
  const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.split("/")[1];
  return siteId + "/" + assetId + "/image." + extension;
}

type DeletionPreparation = { deletion_token: string; bucket_id: string; object_path: string };

async function prepareAssetDeletion(supabase: SupabaseClient, siteId: string, assetId: string) {
  const { data, error } = await supabase.rpc("prepare_site_asset_deletion", {
    p_site_id: siteId,
    p_asset_id: assetId,
  });
  if (error) {
    if (error.code === "23514") throw new Error("asset-referenced");
    throw new Error("asset-delete-prepare-failed");
  }
  return (data as DeletionPreparation[] | null)?.[0] ?? null;
}

async function removePreparedAsset(
  supabase: SupabaseClient,
  storageAdmin: SupabaseClient,
  siteId: string,
  assetId: string,
  prepared: DeletionPreparation,
) {
  const { error: storageError } = await storageAdmin.storage
    .from(prepared.bucket_id).remove([prepared.object_path]);
  if (storageError) throw new Error("storage-delete-failed");

  const { data, error: finalizeError } = await supabase.rpc("finalize_site_asset_deletion", {
    p_site_id: siteId,
    p_asset_id: assetId,
    p_deletion_token: prepared.deletion_token,
  });
  if (finalizeError || data !== true) throw new Error("metadata-delete-failed");
}

export async function ownsSite(supabase: SupabaseClient, siteId: string, userId: string) {
  const { data, error } = await supabase.from("sites").select("id").eq("id", siteId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Site ownership could not be verified.");
  return Boolean(data);
}

export async function listSiteAssets(supabase: SupabaseClient, siteId: string) {
  const { data, error } = await supabase.from("site_assets")
    .select("id, site_id, bucket_id, object_path, mime_type, byte_size, alt_text, created_at")
    .eq("site_id", siteId).is("deletion_token", null)
    .order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error("The media library could not be loaded.");
  return data ?? [];
}

export async function createSiteAsset(input: {
  supabase: SupabaseClient; storageAdmin: SupabaseClient; siteId: string; userId: string;
  bytes: Uint8Array; declaredType: string; altText: string;
}) {
  if (input.bytes.byteLength < 1 || input.bytes.byteLength > SITE_MEDIA_MAX_BYTES) throw new Error("invalid-size");
  const mimeType = detectImageType(input.bytes);
  if (!mimeType || mimeType !== input.declaredType) throw new Error("invalid-image");
  const assetId = crypto.randomUUID();
  const objectPath = mediaObjectPath(input.siteId, assetId, mimeType);
  const metadata = {
    id: assetId, site_id: input.siteId, owner_id: input.userId,
    bucket_id: SITE_MEDIA_BUCKET, object_path: objectPath,
    mime_type: mimeType, byte_size: input.bytes.byteLength, alt_text: input.altText.trim(),
  };
  const { error: insertError } = await input.supabase.from("site_assets").insert(metadata);
  if (insertError) throw new Error("metadata-create-failed");

  const { error: uploadError } = await input.supabase.storage.from(SITE_MEDIA_BUCKET)
    .upload(objectPath, input.bytes, { contentType: mimeType, upsert: false });
  if (uploadError) {
    // An ambiguous upload failure is cleaned up through the same tokenized,
    // Storage-API-only deletion lifecycle used for customer-initiated deletes.
    try {
      const prepared = await prepareAssetDeletion(input.supabase, input.siteId, assetId);
      if (!prepared) throw new Error("asset-delete-prepare-failed");
      await removePreparedAsset(input.supabase, input.storageAdmin, input.siteId, assetId, prepared);
    } catch {
      const cleanupError = new Error("upload-failed-cleanup-pending") as Error & { assetId: string };
      cleanupError.assetId = assetId;
      throw cleanupError;
    }
    throw new Error("upload-failed");
  }
  const { data, error: signedError } = await input.supabase.storage.from(SITE_MEDIA_BUCKET)
    .createSignedUrl(objectPath, 60 * 10);
  if (signedError || !data?.signedUrl) {
    // Keep both records intact: a later authorized GET can mint a fresh URL.
    return { id: assetId, objectPath, mimeType, byteSize: input.bytes.byteLength, altText: metadata.alt_text, signedUrl: null };
  }
  return { id: assetId, objectPath, mimeType, byteSize: input.bytes.byteLength, altText: metadata.alt_text, signedUrl: data.signedUrl };
}

export async function getSiteAssetUrl(supabase: SupabaseClient, siteId: string, assetId: string) {
  const { data: asset, error } = await supabase.from("site_assets")
    .select("id, object_path, mime_type, byte_size, alt_text, created_at")
    .eq("id", assetId).eq("site_id", siteId).is("deletion_token", null).maybeSingle();
  if (error) throw new Error("The media asset could not be loaded.");
  if (!asset) return null;
  const { data, error: signedError } = await supabase.storage.from(SITE_MEDIA_BUCKET).createSignedUrl(asset.object_path, 60 * 10);
  if (signedError || !data?.signedUrl) throw new Error("The media URL could not be created.");
  return { ...asset, signedUrl: data.signedUrl };
}

export async function deleteSiteAsset(
  supabase: SupabaseClient,
  storageAdmin: SupabaseClient,
  siteId: string,
  assetId: string,
) {
  const prepared = await prepareAssetDeletion(supabase, siteId, assetId);
  if (!prepared) return false;
  await removePreparedAsset(supabase, storageAdmin, siteId, assetId, prepared);
  return true;
}
