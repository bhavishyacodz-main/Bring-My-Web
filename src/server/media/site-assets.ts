import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export const SITE_MEDIA_BUCKET = "site-media";
export const SITE_MEDIA_MAX_BYTES = 3 * 1024 * 1024;
export const SITE_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;
export type SiteMediaType = (typeof SITE_MEDIA_TYPES)[number];

export function detectImageType(bytes: Uint8Array): SiteMediaType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  // AVIF is an ISO-BMFF image. The AVIF brand may be the major brand or
  // any compatible brand; valid files commonly use "mif1" as the major brand.
  if (bytes.length >= 16 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") {
    const boxSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
    if (boxSize >= 16 && boxSize <= bytes.length && (boxSize - 16) % 4 === 0) {
      const brands = [String.fromCharCode(...bytes.slice(8, 12))];
      for (let offset = 16; offset < boxSize; offset += 4) {
        brands.push(String.fromCharCode(...bytes.slice(offset, offset + 4)));
      }
      if (brands.includes("avif") || brands.includes("avis")) return "image/avif";
    }
  }
  return null;
}

export function mediaObjectPath(siteId: string, assetId: string, mimeType: SiteMediaType) {
  const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.split("/")[1];
  return siteId + "/" + assetId + "/image." + extension;
}

export async function ownsSite(supabase: SupabaseClient, siteId: string, userId: string) {
  const { data, error } = await supabase.from("sites").select("id").eq("id", siteId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Site ownership could not be verified.");
  return Boolean(data);
}

export const SITE_MEDIA_PAGE_SIZE = 100;

export async function listSiteAssets(supabase: SupabaseClient, siteId: string, offset = 0, limit = SITE_MEDIA_PAGE_SIZE) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000 || !Number.isSafeInteger(limit) || limit < 1 || limit > SITE_MEDIA_PAGE_SIZE) {
    throw new Error("The media library page is invalid.");
  }
  const { data, error } = await supabase.from("site_assets")
    .select("id, site_id, bucket_id, object_path, mime_type, byte_size, alt_text, created_at")
    .eq("site_id", siteId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit);
  if (error) throw new Error("The media library could not be loaded.");
  const rows = data ?? [];
  const hasMore = rows.length > limit;
  return { assets: hasMore ? rows.slice(0, limit) : rows, nextOffset: hasMore ? offset + limit : null };
}

export async function createSiteAsset(input: {
  supabase: SupabaseClient; siteId: string; userId: string;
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
  const { error: insertError } = await input.supabase.rpc("create_site_asset_metadata", {
    p_asset_id: assetId,
    p_site_id: input.siteId,
    p_object_path: objectPath,
    p_mime_type: mimeType,
    p_byte_size: input.bytes.byteLength,
    p_alt_text: metadata.alt_text,
  });
  if (insertError?.code === "55000") throw new Error("site-deletion-pending");
  if (insertError?.code === "P0001" && insertError.message.includes("SITE_STORAGE_LIMIT_EXCEEDED")) {
    throw new Error("site-storage-limit-exceeded");
  }
  if (insertError?.code === "P0001" && insertError.message.includes("FREE_ACCOUNT_STORAGE_LIMIT_EXCEEDED")) {
    throw new Error("free-account-storage-limit-exceeded");
  }
  if (insertError) throw new Error("metadata-create-failed");

  const { error: uploadError } = await input.supabase.storage.from(SITE_MEDIA_BUCKET)
    .upload(objectPath, input.bytes, { contentType: mimeType, upsert: false });
  if (uploadError) {
    // A transport failure is ambiguous. Reserve deletion first so Storage RLS
    // permits only this exact, currently unreferenced object to be removed.
    const { data: prepared, error: prepareError } = await input.supabase.rpc("prepare_site_asset_deletion", {
      p_site_id: input.siteId,
      p_asset_id: assetId,
    });
    const reservation = Array.isArray(prepared) ? prepared[0] : null;
    const deletionToken = reservation && typeof reservation === "object"
      ? (reservation as { deletion_token?: unknown }).deletion_token
      : null;
    if (prepareError || typeof deletionToken !== "string") throw new Error("upload-failed-cleanup-pending");
    const { error: objectCleanupError } = await input.supabase.storage.from(SITE_MEDIA_BUCKET).remove([objectPath]);
    if (objectCleanupError && (objectCleanupError as { statusCode?: string }).statusCode !== "404") throw new Error("upload-failed-cleanup-pending");
    const { data: finalized, error: finalizeError } = await input.supabase.rpc("finalize_site_asset_deletion", {
      p_site_id: input.siteId,
      p_asset_id: assetId,
      p_deletion_token: deletionToken,
    });
    if (finalizeError || finalized !== true) throw new Error("upload-failed-cleanup-pending");
    throw new Error("upload-failed");
  }
  // The route returns a stable same-origin authenticated image endpoint. It mints
  // a short-lived Storage URL only when the browser actually requests the image.
  return { id: assetId, objectPath, mimeType, byteSize: input.bytes.byteLength, altText: metadata.alt_text, signedUrl: null };
}

export async function getSiteAssetUrl(supabase: SupabaseClient, siteId: string, userId: string, assetId: string) {
  const { data: asset, error } = await supabase.from("site_assets")
    .select("id, object_path, mime_type, byte_size, alt_text, created_at")
    .eq("id", assetId).eq("site_id", siteId).eq("owner_id", userId).maybeSingle();
  if (error) throw new Error("The media asset could not be loaded.");
  if (!asset) return null;
  const { data, error: signedError } = await supabase.storage.from(SITE_MEDIA_BUCKET).createSignedUrl(asset.object_path, 60);
  if (signedError || !data?.signedUrl) throw new Error("The media URL could not be created.");
  return { ...asset, signedUrl: data.signedUrl };
}

export async function deleteSiteAsset(supabase: SupabaseClient, siteId: string, assetId: string) {
  const { data: prepared, error: prepareError } = await supabase.rpc("prepare_site_asset_deletion", {
    p_site_id: siteId,
    p_asset_id: assetId,
  });
  if (prepareError) {
    if (prepareError.code === "23514") throw new Error("asset-in-use");
    if (prepareError.code === "55000") throw new Error("site-deletion-pending");
    throw new Error("asset-delete-prepare-failed");
  }
  const reservation = Array.isArray(prepared) ? prepared[0] : null;
  if (!reservation || typeof reservation !== "object") return false;
  const value = reservation as { deletion_token?: unknown; bucket_id?: unknown; object_path?: unknown };
  if (typeof value.deletion_token !== "string" || value.bucket_id !== SITE_MEDIA_BUCKET ||
      typeof value.object_path !== "string" || !value.object_path.startsWith(siteId + "/" + assetId + "/")) {
    throw new Error("asset-delete-prepare-failed");
  }

  const { error: storageError } = await supabase.storage.from(SITE_MEDIA_BUCKET).remove([value.object_path]);
  if (storageError) {
    const statusCode = (storageError as { statusCode?: string }).statusCode;
    if (statusCode === "404") {
      // An earlier interrupted delete may already have removed the object.
    } else if (statusCode === "403") throw new Error("asset-in-use");
    else throw new Error("storage-delete-failed");
  }

  const { data: deleted, error: finalizeError } = await supabase.rpc("finalize_site_asset_deletion", {
    p_site_id: siteId,
    p_asset_id: assetId,
    p_deletion_token: value.deletion_token,
  });
  if (finalizeError) {
    if (finalizeError.code === "23514") throw new Error("asset-in-use");
    throw new Error("metadata-delete-failed");
  }
  if (deleted !== true) throw new Error("metadata-delete-failed");
  return true;
}
