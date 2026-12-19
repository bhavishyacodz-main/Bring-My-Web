import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveSiteDraft } from "@/server/sites/save-site-draft";

export const dynamic = "force-dynamic";

export async function PUT(
  request: Request,
  context: { params: Promise<{ siteId: string }> }
) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1_100_000) {
    return NextResponse.json({ error: "The draft document exceeds the 1 MB save limit." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON draft payload is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "A valid draft payload is required." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).some((key) => !["expectedRevision", "document"].includes(key)) ||
      !Number.isSafeInteger(payload.expectedRevision) || Number(payload.expectedRevision) < 0 ||
      !("document" in payload)) {
    return NextResponse.json({ error: "The draft payload is invalid." }, { status: 400 });
  }

  const { siteId } = await context.params;
  const result = await saveSiteDraft({
    userId: auth.user.id,
    siteId,
    expectedRevision: Number(payload.expectedRevision),
    document: payload.document,
  });

  if (result.ok) return NextResponse.json(result);
  const status = result.reason === "not-found" ? 404 : result.reason === "conflict" ? 409 : result.reason === "too-large" ? 413 : 422;
  return NextResponse.json(result, { status });
}
