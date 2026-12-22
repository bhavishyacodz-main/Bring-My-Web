import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";

export const dynamic = "force-dynamic";

export async function GET() {
  const client = await createClient();
  const { data, error: authError } = await client.auth.getUser();
  if (authError || !data.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!isOwnerUserId(data.user.id)) {
    return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  }
  if (!(await hasOwnerStepUp(client))) {
    return NextResponse.json({ error: "Complete MFA verification before viewing owner audit history." }, { status: 403 });
  }

  try {
    const service = createServiceClient();
    const { data: entries, error } = await service
      .from("owner_audit_logs")
      .select("id,actor_id,action,target_type,target_id,reason,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      return NextResponse.json({ error: "Owner audit history is temporarily unavailable." }, { status: 503 });
    }
    return NextResponse.json({ entries: entries ?? [] }, {
      headers: { "Cache-Control": "private,no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Owner audit service is not configured." }, { status: 503 });
  }
}
