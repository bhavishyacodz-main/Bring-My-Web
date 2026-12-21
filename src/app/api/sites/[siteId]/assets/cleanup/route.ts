import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { ownsSite } from "@/server/media/site-assets";

export const dynamic = "force-dynamic";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;\nconst CLEANUP_BATCH_SIZE = 20;

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) return NextResponse.json({ error: "The website identifier is invalid." }, { status: 400 });

  try {
    if (!await ownsSite(supabase, siteId, auth.user.id)) {
      return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    }
    const { data: reservations, error: reservationError } = await supabase.rpc("list_site_asset_deletion_reservations", {
      p_site_id: siteId,
    });
    if (reservationError || !Array.isArray(reservations)) {
      throw new Error("Pending media cleanup could not be checked.");
    }

    let cleanupPending = 0;
    for (const reservation of reservations.slice(0, CLEANUP_BATCH_SIZE)) {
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
    const { data: remaining, error: remainingError } = await supabase.rpc("list_site_asset_deletion_reservations", {
      p_site_id: siteId,
    });
    if (remainingError || !Array.isArray(remaining)) {
      cleanupPending = Math.max(cleanupPending, 1);
    } else {
      cleanupPending = remaining.length;
    }
    return NextResponse.json({ ok: true, cleanupPending }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Pending media cleanup could not be completed." }, { status: 503 });
  }
}
