import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestBytes } from "@/lib/security/read-bounded-request-text";
import { classifySupabaseAuthFailure } from "@/lib/supabase/auth-failure";
import { createSiteAsset, listSiteAssets, ownsSite, SITE_MEDIA_INPUT_MAX_BYTES, SITE_MEDIA_PAGE_SIZE, SITE_MEDIA_TYPES } from "@/server/media/site-assets";

export const dynamic = "force-dynamic";
const MAX_MULTIPART_BYTES = SITE_MEDIA_INPUT_MAX_BYTES + 64 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function privateJson(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "private, no-store");
  return NextResponse.json(body, { ...init, headers });
}

export async function GET(_request: Request, context: { params: Promise<{ siteId: string }> }) {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) {
    const failure = classifySupabaseAuthFailure(error);
    return privateJson({ code: failure.code, error: failure.message }, { status: failure.status });
  }
  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) return privateJson({ error: "The website identifier is invalid." }, { status: 400 });
  const url = new URL(_request.url);
  const rawOffset = url.searchParams.get("offset");
  const offset = rawOffset === null ? 0 : Number(rawOffset);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
    return privateJson({ error: "The media library page is invalid." }, { status: 400 });
  }
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return privateJson({ error: "This website is unavailable." }, { status: 404 });
    const { data: reservations, error: reservationError } = await supabase.rpc("list_site_asset_deletion_reservations", {
      p_site_id: siteId,
    });
    if (reservationError) throw new Error("Pending media cleanup could not be checked.");
    const cleanupPending = Array.isArray(reservations) ? reservations.length : 0;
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
    return privateJson({ assets, nextOffset: page.nextOffset, cleanupPending, storageUsage }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return privateJson({ error: "The media library could not be loaded." }, { status: 500 }); }
}

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) return privateJson({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) {
    const failure = classifySupabaseAuthFailure(error);
    return privateJson({ code: failure.code, error: failure.message }, { status: failure.status });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
    return privateJson({ error: "A multipart image upload is required." }, { status: 415 });
  }
  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) return privateJson({ error: "The website identifier is invalid." }, { status: 400 });
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return privateJson({ error: "This website is unavailable." }, { status: 404 });
    const boundedUpload = await readBoundedRequestBytes(request, MAX_MULTIPART_BYTES, 30_000);
    if (!boundedUpload.ok) {
      const status = boundedUpload.status;
      const error = status === 413 ? "The original image exceeds the 20 MiB input limit."
        : status === 408 ? "The image upload took too long. Retry the upload."
        : "A valid image upload under 20 MiB is required.";
      return privateJson({ code: status === 408 ? "UPLOAD_TIMEOUT" : status === 413 ? "UPLOAD_TOO_LARGE" : "INVALID_UPLOAD_BODY", error }, { status });
    }
    const body = boundedUpload.bytes;
    const multipartBuffer = new ArrayBuffer(body.byteLength);
    new Uint8Array(multipartBuffer).set(body);
    const formRequest = new Request(request.url, {
      method: "POST",
      headers: { "content-type": request.headers.get("content-type") ?? "" },
      body: multipartBuffer,
    });
    const form = await formRequest.formData();
    const entries = [...form.keys()];
    if (entries.some((key) => !["file", "altText", "assetId"].includes(key)) || entries.filter((key) => key === "file").length !== 1 || entries.filter((key) => key === "assetId").length > 1) {
      return privateJson({ error: "The upload fields are invalid." }, { status: 400 });
    }
    const file = form.get("file");
    const altText = form.get("altText") ?? "";
    const requestedAssetId = form.get("assetId") ?? undefined;
    if (requestedAssetId !== undefined && (typeof requestedAssetId !== "string" || !UUID_PATTERN.test(requestedAssetId))) {
      return privateJson({ error: "The upload retry identifier is invalid." }, { status: 400 });
    }
    if (!(file instanceof File) || typeof altText !== "string" || altText.length > 500) {
      return privateJson({ error: "A valid image and optional alt text are required." }, { status: 400 });
    }
    if (file.size < 1 || file.size > SITE_MEDIA_INPUT_MAX_BYTES) return privateJson({ error: "The original image must be between 1 byte and " + Math.round(SITE_MEDIA_INPUT_MAX_BYTES / (1024 * 1024) * 100) / 100 + " MiB." }, { status: 413 });
    if (!SITE_MEDIA_TYPES.includes(file.type as (typeof SITE_MEDIA_TYPES)[number])) {
      return privateJson({ error: "Use a JPEG, PNG, WebP or AVIF image." }, { status: 415 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploaded = await createSiteAsset({ supabase, siteId, userId: auth.user.id, bytes, declaredType: file.type, altText, assetId: requestedAssetId });
    const asset = { ...uploaded, signedUrl: "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(uploaded.id) + "/image" };
    return privateJson({ asset }, { status: 201 });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "";
    const status = reason === "site-deletion-pending" || reason === "site-storage-limit-exceeded" ||
      reason === "free-account-storage-limit-exceeded" || reason === "idempotency-conflict" ? 409
      : reason === "upload-in-progress" ? 503
      : reason === "invalid-size" ? 413
      : reason === "invalid-image" || reason === "invalid-image-dimensions" ? 415
      : reason === "metadata-create-failed" ? 500 : 502;
    const message = reason === "upload-in-progress"
      ? "This photo upload is still finishing. Retry the same prepared photo shortly."
      : reason === "upload-failed-cleanup-pending"
      ? "The upload failed and cleanup needs attention. Retry after checking the media library."
      : reason === "upload-failed" ? "The image upload failed; its pending metadata was cleaned up."
      : reason === "site-deletion-pending" ? "This website has a pending deletion request. Cancel it before uploading media."
      : reason === "site-storage-limit-exceeded" ? "This website has reached the storage allowance for its active publishing plan. Remove unused media or upgrade the plan."
      : reason === "free-account-storage-limit-exceeded" ? "Your free account has reached its 50 MB draft storage allowance across your websites. Remove unused media or purchase a publishing plan."
      : reason === "idempotency-conflict" ? "This retry identifier was already used for a different image. Select the photo again to start a new upload."
      : reason === "invalid-size" ? "The optimized image must be no larger than 3 MiB."
      : reason === "invalid-image" ? "The file contents do not match a supported image format."
      : reason === "invalid-image-dimensions" ? "The image dimensions are invalid or exceed the safe processing limit."
      : "The image could not be uploaded.";
    return privateJson({ error: message }, { status });
  }
}
