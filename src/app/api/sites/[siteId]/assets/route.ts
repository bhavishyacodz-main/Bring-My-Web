import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { createSiteAsset, listSiteAssets, ownsSite, SITE_MEDIA_MAX_BYTES, SITE_MEDIA_PAGE_SIZE, SITE_MEDIA_TYPES } from "@/server/media/site-assets";

export const dynamic = "force-dynamic";
const MAX_MULTIPART_BYTES = SITE_MEDIA_MAX_BYTES + 64 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function readBoundedUpload(request: Request): Promise<Uint8Array | null> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_MULTIPART_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}


export async function GET(_request: Request, context: { params: Promise<{ siteId: string }> }) {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) return NextResponse.json({ error: "The website identifier is invalid." }, { status: 400 });
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    const { data: reservations, error: reservationError } = await supabase.rpc("list_site_asset_deletion_reservations", {
      p_site_id: siteId,
    });
    if (reservationError) throw new Error("Pending media cleanup could not be checked.");
    let cleanupPending = 0;
    for (const reservation of Array.isArray(reservations) ? reservations : []) {
      if (typeof reservation.asset_id !== "string" || typeof reservation.deletion_token !== "string" ||
          reservation.bucket_id !== "site-media" || typeof reservation.object_path !== "string" ||
          !reservation.object_path.startsWith(siteId + "/" + reservation.asset_id + "/")) {
        cleanupPending += 1;
        continue;
      }
      const { error: storageError } = await supabase.storage.from("site-media").remove([reservation.object_path]);
      if (storageError && (storageError as { statusCode?: string }).statusCode !== "404") {
        cleanupPending += 1;
        continue;
      }
      const { data: finalized, error: finalizeError } = await supabase.rpc("finalize_site_asset_deletion", {
        p_site_id: siteId,
        p_asset_id: reservation.asset_id,
        p_deletion_token: reservation.deletion_token,
      });
      if (finalizeError || finalized !== true) cleanupPending += 1;
    }
    const { data: remainingReservations, error: remainingError } = await supabase.rpc("list_site_asset_deletion_reservations", {
      p_site_id: siteId,
    });
    if (!remainingError && Array.isArray(remainingReservations)) {
      cleanupPending = remainingReservations.length;
    } else if (remainingError) {
      cleanupPending = Math.max(cleanupPending, 1);
    }
    const url = new URL(_request.url);
    const rawOffset = url.searchParams.get("offset");
    const offset = rawOffset === null ? 0 : Number(rawOffset);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
      return NextResponse.json({ error: "The media library page is invalid." }, { status: 400 });
    }
    const page = await listSiteAssets(supabase, siteId, offset, SITE_MEDIA_PAGE_SIZE);
    const { data: usageRows, error: usageError } = await supabase.rpc("get_site_storage_usage", {
      p_site_id: siteId,
    });
    const usage = Array.isArray(usageRows) ? usageRows[0] : null;
    if (usageError || !usage || typeof usage.used_bytes !== "number" ||
        typeof usage.limit_bytes !== "number" || (usage.scope !== "account" && usage.scope !== "website")) {
      throw new Error("Storage usage could not be loaded.");
    }
    const storageUsage = {
      scope: usage.scope,
      usedBytes: usage.used_bytes,
      limitBytes: usage.limit_bytes,
      planTemplateId: typeof usage.plan_template_id === "string" ? usage.plan_template_id : null,
      planDurationDays: typeof usage.plan_duration_days === "number" ? usage.plan_duration_days : null,
    };
    const assets = page.assets.map((entry) => {
      const { object_path, ...asset } = entry;
      void object_path;
      // A same-origin route refreshes the private Storage URL on demand.
      return { ...asset, signedUrl: "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(asset.id) + "/image" };
    });
    return NextResponse.json({ assets, nextOffset: page.nextOffset, cleanupPending, storageUsage }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "The media library could not be loaded." }, { status: 500 }); }
}

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const length = request.headers.get("content-length");
  if (length !== null && !/^\d+$/.test(length)) return NextResponse.json({ error: "The upload size header is invalid." }, { status: 400 });
  if (length !== null && Number(length) > MAX_MULTIPART_BYTES) return NextResponse.json({ error: "The image exceeds the 3 MiB upload limit." }, { status: 413 });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
    return NextResponse.json({ error: "A multipart image upload is required." }, { status: 415 });
  }
  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) return NextResponse.json({ error: "The website identifier is invalid." }, { status: 400 });
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    const body = await readBoundedUpload(request);
    if (!body) return NextResponse.json({ error: "A valid upload under 3 MiB is required." }, { status: 400 });
    const multipartBuffer = new ArrayBuffer(body.byteLength);
    new Uint8Array(multipartBuffer).set(body);
    const formRequest = new Request(request.url, {
      method: "POST",
      headers: { "content-type": request.headers.get("content-type") ?? "" },
      body: multipartBuffer,
    });
    const form = await formRequest.formData();
    const entries = [...form.keys()];
    if (entries.some((key) => !["file", "altText"].includes(key)) || entries.filter((key) => key === "file").length !== 1) {
      return NextResponse.json({ error: "The upload fields are invalid." }, { status: 400 });
    }
    const file = form.get("file");
    const altText = form.get("altText") ?? "";
    if (!(file instanceof File) || typeof altText !== "string" || altText.length > 500) {
      return NextResponse.json({ error: "A valid image and optional alt text are required." }, { status: 400 });
    }
    if (file.size < 1 || file.size > SITE_MEDIA_MAX_BYTES) return NextResponse.json({ error: "The image must be between 1 byte and 3 MiB." }, { status: 413 });
    if (!SITE_MEDIA_TYPES.includes(file.type as (typeof SITE_MEDIA_TYPES)[number])) {
      return NextResponse.json({ error: "Use a JPEG, PNG, WebP or AVIF image." }, { status: 415 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploaded = await createSiteAsset({ supabase, siteId, userId: auth.user.id, bytes, declaredType: file.type, altText });
    const asset = { ...uploaded, signedUrl: "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(uploaded.id) + "/image" };
    return NextResponse.json({ asset }, { status: 201 });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "";
    const status = reason === "site-deletion-pending" || reason === "site-storage-limit-exceeded" ||
      reason === "free-account-storage-limit-exceeded" ? 409 : reason === "invalid-size" ? 413 :
      reason === "invalid-image" ? 415 : reason === "metadata-create-failed" ? 500 : 502;
    const message = reason === "upload-failed-cleanup-pending"
      ? "The upload failed and cleanup needs attention. Retry after checking the media library."
      : reason === "upload-failed" ? "The image upload failed; its pending metadata was cleaned up."
      : reason === "site-deletion-pending" ? "This website has a pending deletion request. Cancel it before uploading media."
      : reason === "site-storage-limit-exceeded" ? "This website has reached the storage allowance for its active publishing plan. Remove unused media or upgrade the plan."
      : reason === "free-account-storage-limit-exceeded" ? "Your free account has reached its 50 MB draft storage allowance across your websites. Remove unused media or purchase a publishing plan."
      : reason === "invalid-image" ? "The file contents do not match a supported image format."
      : "The image could not be uploaded.";
    return NextResponse.json({ error: message }, { status });
  }
}
