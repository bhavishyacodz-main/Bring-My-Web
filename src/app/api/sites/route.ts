import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSiteDraft } from "@/server/sites/create-site-draft";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > 4096)) {
    return NextResponse.json({ error: "The request is too large." }, { status: 413 });
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: "A JSON request is required." }, { status: 415 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "A valid request is required." }, { status: 400 });
  }
  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).some((key) => !["templateId", "name"].includes(key)) ||
      typeof payload.templateId !== "string" || payload.templateId.length > 64 ||
      typeof payload.name !== "string") {
    return NextResponse.json({ error: "The website details are invalid." }, { status: 400 });
  }

  const result = await createSiteDraft({ templateId: payload.templateId, name: payload.name });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.reason === "invalid" ? 400 : 404 });
  }
  return NextResponse.json(result, { status: 201 });
}
