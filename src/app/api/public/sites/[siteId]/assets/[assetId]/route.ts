import { NextResponse } from "next/server";
import { createPublicSupabaseClient } from "@/server/sites/public-supabase-client";
import { getPublicSiteAsset } from "@/server/sites/public-site";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  _request: Request,
  context: { params: Promise<{ siteId: string; assetId: string }> },
) {
  const { siteId, assetId } = await context.params;
  try {
    const asset = await getPublicSiteAsset(siteId, assetId);
    if (!asset) return NextResponse.json({ error: "This published image is unavailable." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });

    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase.storage.from("site-media").createSignedUrl(asset.objectPath, 5 * 60);
    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: "This published image is unavailable." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.redirect(data.signedUrl, {
      status: 307,
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "The published image could not be loaded." }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
