import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSiteDraft } from "@/server/sites/create-site-draft";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";

async function readBoundedJson(request: Request): Promise<unknown | null> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 4096) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > 4096)) {
    return NextResponse.json({ error: "The request is too large." }, { status: 413 });
  }
  const contentType = request.headers.get("content-type")?.trim() ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return NextResponse.json({ error: "A JSON request is required." }, { status: 415 });
  }

  const body = await readBoundedJson(request);
  if (body === null) {
    return NextResponse.json({ error: "A valid JSON request under 4 KB is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "A valid request is required." }, { status: 400 });
  }
  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).some((key) => !["templateId", "name", "requestKey"].includes(key)) ||
      typeof payload.templateId !== "string" || payload.templateId.length > 64 ||
      typeof payload.name !== "string" || typeof payload.requestKey !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.requestKey)) {
    return NextResponse.json({ error: "The website details are invalid." }, { status: 400 });
  }

  try {
    const result = await createSiteDraft({ templateId: payload.templateId, name: payload.name, requestKey: payload.requestKey });
    if (!result.ok) {
      const status = result.reason === "invalid" ? 400 : result.reason === "limit" ? 409 : 404;
      return NextResponse.json({ error: result.message }, { status });
    }
    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "We couldn't create your website draft right now. Your account is unchanged. Please try again shortly." },
      { status: 503 },
    );
  }
}
