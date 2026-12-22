import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSitePublicationReadiness } from "@/server/sites/publication-readiness";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ siteId: string }> },
) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { siteId } = await context.params;
  try {
    const readiness = await getSitePublicationReadiness(auth.user.id, siteId);
    if (!readiness) {
      return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    }
    return NextResponse.json(readiness, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Publication readiness could not be checked." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
