import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteAssetUrl, ownsSite } from "@/server/media/site-assets";
import { classifySupabaseAuthFailure } from "@/lib/supabase/auth-failure";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function privateJson(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function GET(_request: Request, context: { params: Promise<{ siteId: string; assetId: string }> }) {
  let supabase: Awaited<ReturnType<typeof createClient>>;
  let auth: { user: { id: string } | null };
  let authError: unknown;
  try {
    supabase = await createClient();
    const result = await supabase.auth.getUser();
    auth = result.data;
    authError = result.error;
  } catch {
    return privateJson({
      code: "AUTH_UNAVAILABLE",
      error: "Authentication is temporarily unavailable. Please try again shortly.",
    }, 503);
  }
  if (authError || !auth.user) {
    const failure = classifySupabaseAuthFailure(authError);
    return privateJson({ code: failure.code, error: failure.message }, failure.status);
  }

  const { siteId, assetId } = await context.params;
  if (!UUID_PATTERN.test(siteId) || !UUID_PATTERN.test(assetId)) {
    return privateJson({ code: "INVALID_MEDIA_REFERENCE", error: "The website or image identifier is invalid." }, 400);
  }
  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) {
      return privateJson({ code: "SITE_UNAVAILABLE", error: "This website is unavailable." }, 404);
    }
    const asset = await getSiteAssetUrl(supabase, siteId, auth.user.id, assetId);
    if (!asset) return privateJson({ code: "ASSET_UNAVAILABLE", error: "This image is unavailable." }, 404);
    return NextResponse.redirect(asset.signedUrl, {
      status: 307,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } catch {
    return privateJson({
      code: "ASSET_PREVIEW_UNAVAILABLE",
      error: "The image preview is temporarily unavailable. Please try again.",
    }, 503);
  }
}
