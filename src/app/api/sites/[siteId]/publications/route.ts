import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { listSitePublications, publishSiteSnapshot } from "@/server/sites/publications";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ siteId: string }> }) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { siteId } = await context.params;
  const rawLimit = new URL(request.url).searchParams.get("limit");
  const limit = rawLimit === null ? 25 : Number(rawLimit);
  try {
    const history = await listSitePublications(auth.user.id, siteId, limit);
    if (!history) return NextResponse.json({ error: "This website is unavailable." }, { status: 404 });
    return NextResponse.json({ publications: history }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Publication history could not be loaded." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
}

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "A valid JSON payload is required." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "The publication payload is invalid." }, { status: 400 });
  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).some((key) => !["expectedDraftRevision", "expectedPublicationVersion"].includes(key)) ||
      !Number.isSafeInteger(payload.expectedDraftRevision) || Number(payload.expectedDraftRevision) < 0 ||
      !(payload.expectedPublicationVersion === null || (Number.isSafeInteger(payload.expectedPublicationVersion) && Number(payload.expectedPublicationVersion) >= 0))) {
    return NextResponse.json({ error: "The publication payload is invalid." }, { status: 400 });
  }

  const { siteId } = await context.params;
  try {
    const result = await publishSiteSnapshot({
      userId: auth.user.id, siteId,
      expectedDraftRevision: Number(payload.expectedDraftRevision),
      expectedPublicationVersion: payload.expectedPublicationVersion as number | null,
    });
    if (result.ok) return NextResponse.json({ ...result, publicUrl: "/s/" + siteId }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
    const status = result.reason === "not-found" ? 404 : result.reason === "conflict" ? 409 : result.reason === "entitlement-required" ? 402 : 422;
    return NextResponse.json(result, { status });
  } catch {
    return NextResponse.json({ error: "The publication snapshot could not be created." }, { status: 500 });
  }
}
