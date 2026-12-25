import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireUser();
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("site_enquiries")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", user.id)
    .is("read_at", null)
    .is("archived_at", null);

  if (error) {
    return NextResponse.json({ error: "Unread enquiries are temporarily unavailable." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return NextResponse.json({ unreadCount: count ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
