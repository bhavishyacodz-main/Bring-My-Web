import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveSiteDraft } from "@/server/sites/save-site-draft";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";

const MAX_REQUEST_BYTES = 1_100_000;

type ReadBodyResult =
  | { ok: true; text: string }
  | { ok: false; status: 400 | 413 };

async function readBoundedBody(request: Request): Promise<ReadBodyResult> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) return { ok: false, status: 400 };
    if (Number(contentLength) > MAX_REQUEST_BYTES) return { ok: false, status: 413 };
  }

  if (!request.body) return { ok: false, status: 400 };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400 };
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(combined) };
  } catch {
    return { ok: false, status: 400 };
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ siteId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const contentType = request.headers.get("content-type")?.trim() ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return NextResponse.json({ error: "A JSON request is required." }, { status: 415 });
  }

  const boundedBody = await readBoundedBody(request);
  if (!boundedBody.ok) {
    if (boundedBody.status === 413) {
      return NextResponse.json({ error: "The draft document exceeds the 1 MB save limit." }, { status: 413 });
    }
    return NextResponse.json({ error: "A valid JSON draft payload is required." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = JSON.parse(boundedBody.text);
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
  try {
    const result = await saveSiteDraft({
      userId: auth.user.id,
      siteId,
      expectedRevision: Number(payload.expectedRevision),
      document: payload.document,
    });

    if (result.ok) return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
    const status = result.reason === "not-found" ? 404 : result.reason === "conflict" ? 409 : result.reason === "too-large" ? 413 : result.reason === "invalid" ? 400 : 422;
    return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
  } catch (cause) {
    const failure = cause && typeof cause === "object"
      ? cause as { name?: unknown; code?: unknown }
      : null;
    console.error("[draft-save] persistence failed", {
      siteId,
      errorName: typeof failure?.name === "string" ? failure.name : "UnknownError",
      errorCode: typeof failure?.code === "string" ? failure.code : undefined,
    });
    return NextResponse.json(
      { error: "The draft could not be saved or confirmed. Your edits are still in this editor. Please retry; if it continues, contact support with the time of this error." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
