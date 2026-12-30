import { launchIds } from "@/features/templates/launch";
import { createClient } from "@/lib/supabase/server";
import { listSitesForUser } from "@/server/sites/list-sites";
import { NextResponse } from "next/server";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // A renewal can belong to a retired design. Never cache account-specific plans publicly.
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error && error.name !== "AuthSessionMissingError") throw error;
    const visible = new Set(launchIds);
    if (data.user) {
      for (const site of await listSitesForUser(data.user.id)) visible.add(site.templateId);
    }
    const plans = (await listPublicCommercialPlans()).filter(plan => visible.has(plan.templateId));
    return NextResponse.json({ plans }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Publishing plans are temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
