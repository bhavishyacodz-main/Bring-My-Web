import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const client = await createClient();
  const { data: auth, error } = await client.auth.getUser();
  if (error || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!isOwnerUserId(auth.user.id)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > 4096)) return NextResponse.json({ error: "Request too large." }, { status: 413 });
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return NextResponse.json({ error: "A JSON request is required." }, { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) return NextResponse.json({ error: "A request body is required." }, { status: 400 });
  const chunks: Uint8Array[] = [];
  let total = 0;
  let body: unknown;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 4096) {
        await reader.cancel();
        return NextResponse.json({ error: "Request too large." }, { status: 413 });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  } finally {
    reader.releaseLock();
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid trial request." }, { status: 400 });
  const p = body as Record<string, unknown>;
  if (Object.keys(p).some((key) => !["ownerId", "siteId", "reason"].includes(key)) ||
    typeof p.ownerId !== "string" || !UUID.test(p.ownerId) ||
    typeof p.siteId !== "string" || !UUID.test(p.siteId) ||
    typeof p.reason !== "string" || p.reason.trim().length < 10 || p.reason.trim().length > 1000) {
    return NextResponse.json({ error: "Provide valid customer and website IDs and an approval reason." }, { status: 400 });
  }
  try {
    const service = createServiceClient();
    const { data, error: grantError } = await service.rpc("grant_customer_complimentary_trial", {
      p_owner_id: p.ownerId, p_site_id: p.siteId,
    });
    const entitlement = Array.isArray(data) ? data[0] : null;
    if (grantError || !entitlement?.entitlement_id) {
      const status = grantError?.code === "P0002" ? 404 : grantError?.code === "P0001" ? 409 : 400;
      return NextResponse.json({ error: "The complimentary trial could not be granted. Check website ownership and previous trial use." }, { status });
    }
    const { error: auditError } = await service.from("owner_audit_logs").insert({
      actor_id: auth.user.id, action: "customer_trial.granted", target_type: "site_publish_entitlement",
      target_id: entitlement.entitlement_id, reason: p.reason.trim(),
      metadata: { owner_id: p.ownerId, site_id: p.siteId, duration_hours: 24 },
    });
    if (auditError) {
      await service.from("site_publish_entitlements").update({ expires_at: new Date().toISOString() }).eq("id", entitlement.entitlement_id);
      return NextResponse.json({ error: "Trial was disabled because its audit record could not be written." }, { status: 503 });
    }
    return NextResponse.json({ entitlementId: entitlement.entitlement_id, startsAt: entitlement.starts_at, expiresAt: entitlement.expires_at }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Owner trial service is not configured." }, { status: 503 }); }
}
