import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { listSitePublications, publishSiteSnapshot } from "@/server/sites/publications";

export const dynamic = "force-dynamic";

const MAX_PUBLICATION_REQUEST_BYTES = 4096;

async function readBoundedJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }> {
  const length = request.headers.get("content-length");
  if (length !== null) {
    if (!/^\d+$/.test(length)) return { ok: false, status: 400 };
    if (Number(length) > MAX_PUBLICATION_REQUEST_BYTES) return { ok: false, status: 413 };
  }
  if (!request.body) return { ok: false, status: 400 };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_PUBLICATION_REQUEST_BYTES) {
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
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown };
  } catch {
    return { ok: false, status: 400 };
  }
}

export async function GET(request: Request, context: { params: Promise<{ siteId: string }> }) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { siteId } = await context.params;
  const rawLimit = new URL(request.url).searchParams.get("limit");
  const limit = rawLimit === null ? 25 : Number(rawLimit);
  if (rawLimit !== null && (!/^\d+$/.test(rawLimit) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100)) {
    return NextResponse.json({ error: "The publication history limit must be between 1 and 100." }, { status: 400 });
  }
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

  const contentType = request.headers.get("content-type")?.trim() ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return NextResponse.json({ error: "A JSON publication payload is required." }, { status: 415 });
  }
  const boundedBody = await readBoundedJson(request);
  if (!boundedBody.ok) {
    return NextResponse.json(
      { error: boundedBody.status === 413 ? "The publication request exceeds the 4 KB limit." : "A valid JSON publication payload is required." },
      { status: boundedBody.status },
    );
  }
  const body = boundedBody.value;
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
