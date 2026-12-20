import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createStorageAdminClient } from "@/lib/supabase/admin";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { createSiteAsset, listSiteAssets, ownsSite, SITE_MEDIA_MAX_BYTES, SITE_MEDIA_TYPES } from "@/server/media/site-assets";

export const dynamic = "force-dynamic";
const MAX_MULTIPART_BYTES = SITE_MEDIA_MAX_BYTES + 64 * 1024;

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
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    const assets = await listSiteAssets(supabase, siteId);
    const withUrls = await Promise.all(assets.map(async ({ object_path: objectPath, ...asset }) => {
      const { data } = await supabase.storage.from("site-media").createSignedUrl(objectPath, 60 * 10);
      return { ...asset, signedUrl: data?.signedUrl ?? null };
    }));
    return NextResponse.json({ assets: withUrls }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "The media library could not be loaded." }, { status: 500 }); }
}

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const length = request.headers.get("content-length");
  if (length !== null && !/^\d+$/.test(length)) return NextResponse.json({ error: "The upload size header is invalid." }, { status: 400 });
  if (length !== null && Number(length) > MAX_MULTIPART_BYTES) return NextResponse.json({ error: "The image exceeds the 10 MB upload limit." }, { status: 413 });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
    return NextResponse.json({ error: "A multipart image upload is required." }, { status: 415 });
  }
  const { siteId } = await context.params;
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    const body = await readBoundedUpload(request);
    if (!body) return NextResponse.json({ error: "A valid upload under 10 MB is required." }, { status: 400 });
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
    if (file.size < 1 || file.size > SITE_MEDIA_MAX_BYTES) return NextResponse.json({ error: "The image must be between 1 byte and 10 MB." }, { status: 413 });
    if (!SITE_MEDIA_TYPES.includes(file.type as (typeof SITE_MEDIA_TYPES)[number])) {
      return NextResponse.json({ error: "Use a JPEG, PNG, WebP or AVIF image." }, { status: 415 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const storageAdmin = createStorageAdminClient();
    const asset = await createSiteAsset({ supabase, storageAdmin, siteId, userId: auth.user.id, bytes, declaredType: file.type, altText });
    return NextResponse.json({ asset }, { status: 201 });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "";
    const pendingAssetId = cause && typeof cause === "object" && "assetId" in cause &&
      typeof cause.assetId === "string" ? cause.assetId : undefined;
    const status = reason === "invalid-size" ? 413 : reason === "invalid-image" ? 415 :
      reason === "metadata-create-failed" ? 500 : 502;
    const message = reason === "upload-failed-cleanup-pending"
      ? "The upload failed and cleanup remains pending. Retry deletion using the returned assetId."
      : reason === "upload-failed" ? "The image upload failed; its pending metadata was cleaned up."
      : reason === "invalid-image" ? "The file contents do not match a supported image format."
      : "The image could not be uploaded.";
    return NextResponse.json({ error: message, ...(pendingAssetId ? { assetId: pendingAssetId } : {}) }, { status });
  }
}
