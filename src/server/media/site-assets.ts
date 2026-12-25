import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export const SITE_MEDIA_BUCKET = "site-media";
export const SITE_MEDIA_MAX_BYTES = 3 * 1024 * 1024;
export const SITE_MEDIA_INPUT_MAX_BYTES = 20 * 1024 * 1024;
export const SITE_MEDIA_MAX_DIMENSION = 12_000;
export const SITE_MEDIA_MAX_PIXELS = 40_000_000;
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

export function detectImageDimensions(bytes: Uint8Array, mimeType: SiteMediaType): { width: number; height: number } | null {
  const u16be = (offset: number) => offset + 2 <= bytes.length ? (bytes[offset] << 8) | bytes[offset + 1] : 0;
  const u24le = (offset: number) => offset + 3 <= bytes.length
    ? bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) : 0;
  const u32be = (offset: number) => offset + 4 <= bytes.length
    ? ((bytes[offset] * 0x1000000) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]) >>> 0 : 0;
  const text = (offset: number, length: number) => String.fromCharCode(...bytes.slice(offset, offset + length));

  if (mimeType === "image/png" && bytes.length >= 24 && text(12, 4) === "IHDR") {
    return { width: u32be(16), height: u32be(20) };
  }
  if (mimeType === "image/jpeg") {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const length = u16be(offset);
      if (length < 2 || offset + length > bytes.length) return null;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
        return { height: u16be(offset + 3), width: u16be(offset + 5) };
      }
      offset += length;
    }
    return null;
  }
  if (mimeType === "image/webp" && bytes.length >= 25) {
    const chunk = text(12, 4);
    if (chunk === "VP8X" && bytes.length >= 30) return { width: u24le(24) + 1, height: u24le(27) + 1 };
    if (chunk === "VP8 " && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const b1=bytes[21],b2=bytes[22],b3=bytes[23],b4=bytes[24];
      return { width: 1 + (((b2 & 0x3f) << 8) | b1), height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)) };
    }
  }
  if (mimeType === "image/avif") {
    for (let offset = 4; offset + 20 <= bytes.length; offset += 1) {
      if (text(offset, 4) === "ispe") return { width: u32be(offset + 8), height: u32be(offset + 12) };
    }
  }
  return null;
}

export function validateImageDimensions(bytes: Uint8Array, mimeType: SiteMediaType) {
  const dimensions = detectImageDimensions(bytes, mimeType);
  if (!dimensions || !Number.isSafeInteger(dimensions.width) || !Number.isSafeInteger(dimensions.height) ||
      dimensions.width < 1 || dimensions.height < 1 ||
      dimensions.width > SITE_MEDIA_MAX_DIMENSION || dimensions.height > SITE_MEDIA_MAX_DIMENSION ||
      dimensions.width * dimensions.height > SITE_MEDIA_MAX_PIXELS) {
    throw new Error("invalid-image-dimensions");
  }
  return dimensions;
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
  bytes: Uint8Array; declaredType: string; altText: string; assetId?: string;
}) {
  if (input.bytes.byteLength < 1 || input.bytes.byteLength > SITE_MEDIA_MAX_BYTES) throw new Error("invalid-size");
  const mimeType = detectImageType(input.bytes);
  if (!mimeType || mimeType !== input.declaredType) throw new Error("invalid-image");
  try { validateImageDimensions(input.bytes, mimeType); } catch { throw new Error("invalid-image-dimensions"); }
  const requestedAssetId = input.assetId;
  if (requestedAssetId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedAssetId)) throw new Error("invalid-asset-id");
  const assetId = requestedAssetId || crypto.randomUUID();
  const objectPath = mediaObjectPath(input.siteId, assetId, mimeType);
  const readExistingAsset = () => input.supabase.from("site_assets")
    .select("id, site_id, owner_id, object_path, mime_type, byte_size, alt_text")
    .eq("id", assetId).eq("site_id", input.siteId).eq("owner_id", input.userId).maybeSingle();
  const existingResult = await readExistingAsset();
  if (existingResult.error) throw new Error("metadata-read-failed");
  let existing = existingResult.data;
  const matchesRequestedUpload = (asset: typeof existing) => !asset ||
    (asset.object_path === objectPath && asset.mime_type === mimeType && asset.byte_size === input.bytes.byteLength);
  if (!matchesRequestedUpload(existing)) throw new Error("idempotency-conflict");
  const returnExistingIfStored = async (asset: NonNullable<typeof existing>) => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const { data: existingUrl } = await input.supabase.storage.from(SITE_MEDIA_BUCKET).createSignedUrl(asset.object_path, 60);
      if (existingUrl?.signedUrl) return { id: asset.id, objectPath: asset.object_path, mimeType: asset.mime_type, byteSize: asset.byte_size, altText: asset.alt_text, signedUrl: existingUrl.signedUrl };
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
    }
    return null;
  };
  if (existing) {
    const stored = await returnExistingIfStored(existing);
    if (stored) return stored;
  }
  const metadata = {
    id: assetId, site_id: input.siteId, owner_id: input.userId,
    bucket_id: SITE_MEDIA_BUCKET, object_path: objectPath,
    mime_type: mimeType, byte_size: input.bytes.byteLength, alt_text: input.altText.trim(),
  };
  let insertError: { code: string; message: string } | null = null;
  if (!existing) {
    const inserted = await input.supabase.rpc("create_site_asset_metadata", {
      p_asset_id: assetId,
      p_site_id: input.siteId,
      p_object_path: objectPath,
      p_mime_type: mimeType,
      p_byte_size: input.bytes.byteLength,
      p_alt_text: metadata.alt_text,
    });
    insertError = inserted.error;
    if (insertError?.code === "23505") {
      const raced = await readExistingAsset();
      if (raced.error) throw new Error("metadata-read-failed");
      if (!raced.data || !matchesRequestedUpload(raced.data)) throw new Error("metadata-create-failed");
      existing = raced.data;
      const stored = await returnExistingIfStored(existing);
      if (stored) return stored;
      insertError = null;
    }
  }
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
    if (existing) {
      const recovered = await returnExistingIfStored(existing);
      if (recovered) return recovered;
      // Another request may still be writing the same idempotent object. Never
      // reserve deletion for an asset another request may be uploading.
      throw new Error("upload-in-progress");
    }
    const { data: recoveredUrl } = await input.supabase.storage.from(SITE_MEDIA_BUCKET).createSignedUrl(objectPath, 60);
    if (recoveredUrl?.signedUrl) return { id: assetId, objectPath, mimeType, byteSize: input.bytes.byteLength, altText: metadata.alt_text, signedUrl: recoveredUrl.signedUrl };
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
