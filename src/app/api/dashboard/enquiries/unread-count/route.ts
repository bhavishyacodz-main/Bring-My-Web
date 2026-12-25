import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError) {
      const transient = authError.status === 0 || authError.status === 429 || (authError.status ?? 0) >= 500;
      return NextResponse.json({ error: transient ? "Your session could not be verified right now." : "Please sign in to view enquiries." }, {
        status: transient ? 503 : 401, headers: { "Cache-Control": "no-store" },
      });
    }
    if (!data.user) {
      return NextResponse.json({ error: "Please sign in to view enquiries." }, {
        status: 401, headers: { "Cache-Control": "no-store" },
      });
    }

    const { count, error } = await supabase
      .from("site_enquiries")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", data.user.id)
      .is("read_at", null)
      .is("archived_at", null);

    if (error || !Number.isSafeInteger(count) || (count as number) < 0) {
      console.error("[enquiries.unread-count]", {
        code: error?.code ?? "INVALID_COUNT",
        message: error?.message?.slice(0, 240) ?? "The database returned an invalid unread count.",
      });
      return NextResponse.json({ error: "Unread enquiries are temporarily unavailable." }, {
        status: 503, headers: { "Cache-Control": "no-store" },
      });
    }
    return NextResponse.json({ unreadCount: count }, { headers: { "Cache-Control": "no-store" } });
  } catch (reason) {
    console.error("[enquiries.unread-count] unexpected failure", {
      message: reason instanceof Error ? reason.message.slice(0, 240) : "Unknown error",
    });
    return NextResponse.json({ error: "The enquiry service is temporarily unavailable." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
