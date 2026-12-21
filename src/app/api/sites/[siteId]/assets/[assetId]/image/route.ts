import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteAssetUrl, ownsSite } from "@/server/media/site-assets";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ siteId: string; assetId: string }> }) {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { siteId, assetId } = await context.params;
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) {
      return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    }
    const asset = await getSiteAssetUrl(supabase, siteId, auth.user.id, assetId);
    if (!asset) return NextResponse.json({ error: "This image is unavailable." }, { status: 404 });
    return NextResponse.redirect(asset.signedUrl, {
      status: 307,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } catch {
    return NextResponse.json({ error: "The image preview is temporarily unavailable." }, { status: 503 });
  }
}
