import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";
const templates = ["tpl_biostudio_v1", "tpl_skillbridge_education_v1", "tpl_rentanything_auto_v1"];

async function authenticate() {
  const client = await createClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  if (!isOwnerUserId(data.user.id)) return { response: NextResponse.json({ error: "Owner access required." }, { status: 403 }) };
  return { user: data.user };
}
async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) { const { done, value } = await reader.read(); if (done) break; total += value.byteLength; if (total > 4096) { await reader.cancel(); return null; } chunks.push(value); }
  } catch { return null; } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown; } catch { return null; }
}

export async function GET() {
  const auth = await authenticate(); if ("response" in auth) return auth.response;
  try {
    const service = createServiceClient();
    const { data, error } = await service.from("customer_plan_offers")
      .select("id,owner_id,site_id,template_id,discount_percent,fixed_price_inr,starts_at,expires_at,max_redemptions,redeemed_count,reserved_count,active,created_at")
      .order("created_at", { ascending: false }).limit(200);
    if (error) return NextResponse.json({ error: "Offer records could not be loaded." }, { status: 503 });
    return NextResponse.json({ offers: data ?? [] }, { headers: { "Cache-Control": "private,no-store" } });
  } catch { return NextResponse.json({ error: "Owner offer service is not configured." }, { status: 503 }); }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const auth = await authenticate(); if ("response" in auth) return auth.response;
  const body = await readBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid offer request." }, { status: 400 });
  const p = body as Record<string, unknown>;
  const keys = ["ownerId", "siteId", "templateId", "kind", "value", "startsAt", "expiresAt", "maxRedemptions", "reason"];
  if (Object.keys(p).some((key) => !keys.includes(key)) ||
    typeof p.ownerId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.ownerId) ||
    (p.siteId !== null && p.siteId !== undefined && (typeof p.siteId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.siteId))) ||
    typeof p.templateId !== "string" || !templates.includes(p.templateId) ||
    !["fixed", "percent"].includes(String(p.kind)) ||
    typeof p.value !== "number" || !Number.isSafeInteger(p.value) ||
    (p.kind === "fixed" ? p.value < 1 || p.value > 10000000 : p.value < 1 || p.value > 90) ||
    typeof p.startsAt !== "string" || typeof p.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(p.startsAt)) || !Number.isFinite(Date.parse(p.expiresAt)) || Date.parse(p.expiresAt) <= Date.parse(p.startsAt) ||
    typeof p.maxRedemptions !== "number" || !Number.isSafeInteger(p.maxRedemptions) || p.maxRedemptions < 1 || p.maxRedemptions > 10000 ||
    typeof p.reason !== "string" || p.reason.trim().length < 10 || p.reason.trim().length > 1000) {
    return NextResponse.json({ error: "Provide a valid customer, template, offer value, date window, redemption limit and reason." }, { status: 400 });
  }
  try {
    const service = createServiceClient();
    const rpc = p.kind === "fixed" ? "grant_customer_fixed_price_offer" : "grant_customer_plan_offer";
    const args = p.kind === "fixed" ? {
      p_owner_id: p.ownerId, p_site_id: p.siteId ?? null, p_template_id: p.templateId,
      p_fixed_price_inr: p.value, p_starts_at: p.startsAt, p_expires_at: p.expiresAt, p_max_redemptions: p.maxRedemptions,
    } : {
      p_owner_id: p.ownerId, p_site_id: p.siteId ?? null, p_template_id: p.templateId,
      p_discount_percent: p.value, p_starts_at: p.startsAt, p_expires_at: p.expiresAt, p_max_redemptions: p.maxRedemptions,
    };
    const { data: offerId, error: grantError } = await service.rpc(rpc, args);
    if (grantError || typeof offerId !== "string") {
      const status = grantError?.code === "P0002" ? 404 : grantError?.code === "22023" ? 400 : 409;
      return NextResponse.json({ error: "The offer could not be granted. Check the customer and website details." }, { status });
    }
    const { error: auditError } = await service.from("owner_audit_logs").insert({
      actor_id: auth.user.id, action: "customer_offer.granted", target_type: "customer_plan_offer",
      target_id: offerId, reason: p.reason.trim(),
      metadata: { owner_id: p.ownerId, site_id: p.siteId ?? null, template_id: p.templateId, kind: p.kind, value: p.value, max_redemptions: p.maxRedemptions },
    });
    if (auditError) {
      await service.from("customer_plan_offers").update({ active: false }).eq("id", offerId);
      return NextResponse.json({ error: "Offer grant was rolled back because its audit record could not be written." }, { status: 503 });
    }
    return NextResponse.json({ offerId }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Owner offer service is not configured." }, { status: 503 }); }
}
