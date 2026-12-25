import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const supabase = await createClient();
    const { count, error } = await supabase
      .from("site_enquiries")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id)
      .is("read_at", null)
      .is("archived_at", null);

    if (error || !Number.isSafeInteger(count) || (count as number) < 0) {
      return NextResponse.json({ error: "Unread enquiries are temporarily unavailable." }, {
        status: 503, headers: { "Cache-Control": "no-store" },
      });
    }
    return NextResponse.json({ unreadCount: count }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Your session could not be verified." }, {
      status: 401, headers: { "Cache-Control": "no-store" },
    });
  }
}
