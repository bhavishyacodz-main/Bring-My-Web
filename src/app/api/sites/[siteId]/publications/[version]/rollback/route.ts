import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { rollbackSitePublication } from "@/server/sites/publications";

export const dynamic = "force-dynamic";

const MAX_ROLLBACK_REQUEST_BYTES = 4096;

async function readBoundedJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }> {
  const length = request.headers.get("content-length");
  if (length !== null) {
    if (!/^\d+$/.test(length)) return { ok: false, status: 400 };
    if (Number(length) > MAX_ROLLBACK_REQUEST_BYTES) return { ok: false, status: 413 };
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
      if (total > MAX_ROLLBACK_REQUEST_BYTES) {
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

export async function POST(request: Request, context: { params: Promise<{ siteId: string; version: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "A JSON rollback payload is required." }, { status: 415 });
  }
  const boundedBody = await readBoundedJson(request);
  if (!boundedBody.ok) {
    return NextResponse.json(
      { error: boundedBody.status === 413 ? "The rollback request exceeds the 4 KB limit." : "A valid JSON rollback payload is required." },
      { status: boundedBody.status },
    );
  }
  const body = boundedBody.value;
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
