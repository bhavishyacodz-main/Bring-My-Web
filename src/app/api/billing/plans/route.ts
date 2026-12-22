import { NextResponse } from "next/server";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const plans = await listPublicCommercialPlans();
    return NextResponse.json({ plans }, {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
    });
  } catch {
    return NextResponse.json(
      { error: "Publishing plans are temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
