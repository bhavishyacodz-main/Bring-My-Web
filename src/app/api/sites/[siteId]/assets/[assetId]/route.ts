import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { deleteSiteAsset, getSiteAssetUrl, ownsSite } from "@/server/media/site-assets";
import { collectSiteAssetIds } from "@/server/media/asset-references";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Context = { params: Promise<{ siteId: string; assetId: string }> };

export async function GET(_request: Request, context: Context) {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { siteId, assetId } = await context.params;
  if (!UUID_PATTERN.test(siteId) || !UUID_PATTERN.test(assetId)) return NextResponse.json({ error: "The website or image identifier is invalid." }, { status: 400 });
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    const asset = await getSiteAssetUrl(supabase, siteId, auth.user.id, assetId);
    return asset ? NextResponse.json({ asset }, { headers: { "Cache-Control": "private, no-store" } }) : NextResponse.json({ error: "This image is unavailable." }, { status: 404 });
  } catch { return NextResponse.json({ error: "The image URL could not be created." }, { status: 500 }); }
}

export async function DELETE(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { siteId, assetId } = await context.params;
  if (!UUID_PATTERN.test(siteId) || !UUID_PATTERN.test(assetId)) {
    return NextResponse.json({ error: "The website or image identifier is invalid." }, { status: 400 });
  }
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    const { data: site, error: siteError } = await supabase.from("sites")
      .select("draft_content").eq("id", siteId).eq("user_id", auth.user.id).maybeSingle();
    if (siteError) throw new Error("The saved draft could not be checked for image usage.");
    if (site && collectSiteAssetIds(site.draft_content).includes(assetId)) {
      return NextResponse.json({ error: "This image is used by the saved website. Replace it in the editor before deleting it." }, { status: 409 });
    }
    const { data: historicalUse, error: historyError } = await supabase.from("site_publications")
      .select("publication_version").eq("site_id", siteId).contains("asset_ids", [assetId]).limit(1);
    if (historyError) throw new Error("Publication history could not be checked for image usage.");
    if (historicalUse?.length) {
      return NextResponse.json({ error: "This image is retained by publication history and cannot be deleted." }, { status: 409 });
    }
    const deleted = await deleteSiteAsset(supabase, siteId, assetId);
    return deleted ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This image is unavailable." }, { status: 404 });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "";
    if (reason === "asset-in-use") {
      return NextResponse.json({ error: "This image is used by a saved website, publication or fleet vehicle and cannot be deleted." }, { status: 409 });
    }
    if (reason === "site-deletion-pending") {
      return NextResponse.json({ error: "This website has a pending deletion request. Cancel it before deleting media." }, { status: 409 });
    }
    const message = reason === "metadata-delete-failed"
      ? "The image bytes were removed, but its metadata needs cleanup."
      : "The image could not be deleted.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
