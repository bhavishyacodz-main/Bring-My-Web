import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createStorageAdminClient } from "@/lib/supabase/admin";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { deleteSiteAsset, getSiteAssetUrl, ownsSite } from "@/server/media/site-assets";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ siteId: string; assetId: string }> };

export async function GET(_request: Request, context: Context) {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { siteId, assetId } = await context.params;
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    const asset = await getSiteAssetUrl(supabase, siteId, assetId);
    return asset ? NextResponse.json({ asset }, { headers: { "Cache-Control": "private, no-store" } }) : NextResponse.json({ error: "This image is unavailable." }, { status: 404 });
  } catch { return NextResponse.json({ error: "The image URL could not be created." }, { status: 500 }); }
}

export async function DELETE(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { siteId, assetId } = await context.params;
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    const storageAdmin = createStorageAdminClient();
    const deleted = await deleteSiteAsset(supabase, storageAdmin, siteId, assetId);
    return deleted ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This image is unavailable." }, { status: 404 });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "";
    if (reason === "asset-referenced") {
      return NextResponse.json({ error: "This image is used by the saved website. Replace it in the editor before deleting it." }, { status: 409 });
    }
    const message = reason === "metadata-delete-failed"
      ? "The image was removed, but metadata finalization needs to be retried."
      : reason === "storage-delete-failed"
        ? "The image could not be removed from Storage. Its metadata is retained for a safe retry."
        : "The image could not be deleted.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
