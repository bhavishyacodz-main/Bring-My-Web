import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { rollbackSitePublication } from "@/server/sites/publications";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ siteId: string; version: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "A valid JSON payload is required." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "The rollback payload is invalid." }, { status: 400 });
  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).some((key) => key !== "expectedPublicationVersion") ||
      !(payload.expectedPublicationVersion === null || (Number.isSafeInteger(payload.expectedPublicationVersion) && Number(payload.expectedPublicationVersion) >= 0))) {
    return NextResponse.json({ error: "The rollback payload is invalid." }, { status: 400 });
  }

  const { siteId, version } = await context.params;
  const targetPublicationVersion = Number(version);
  if (!/^\d+$/.test(version) || !Number.isSafeInteger(targetPublicationVersion) || targetPublicationVersion < 1) {
    return NextResponse.json({ error: "The target publication version is invalid." }, { status: 400 });
  }

  try {
    const result = await rollbackSitePublication({
      userId: auth.user.id, siteId, targetPublicationVersion,
      expectedPublicationVersion: payload.expectedPublicationVersion as number | null,
    });
    if (result.ok) return NextResponse.json({ ...result, publicUrl: "/s/" + siteId }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
    const status = result.reason === "not-found" ? 404 : result.reason === "conflict" ? 409 : result.reason === "entitlement-required" ? 402 : 422;
    return NextResponse.json(result, { status });
  } catch {
    return NextResponse.json({ error: "The rollback publication could not be created." }, { status: 500 });
  }
}
