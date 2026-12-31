import { launchIds } from "@/features/templates/launch";
import { createClient } from "@/lib/supabase/server";
import { listSitesForUser } from "@/server/sites/list-sites";
import { NextResponse } from "next/server";
import { listPublicCommercialPlans, listCommercialPlansForSites } from "@/server/billing/list-commercial-plans";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // A renewal can belong to a retired design. Never cache account-specific plans publicly.
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error && error.name !== "AuthSessionMissingError") throw error;
    const visible = new Set(launchIds);
    const sites=data.user?await listSitesForUser(data.user.id):[];
    for(const site of sites)visible.add(site.templateId);
    const plans = (await listPublicCommercialPlans()).filter(plan => visible.has(plan.templateId));
    return NextResponse.json({ plans: await listCommercialPlansForSites(sites,plans) }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Publishing plans are temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
