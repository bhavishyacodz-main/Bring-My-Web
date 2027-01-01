import { instant } from "@/features/templates/instant/model";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";

export const dynamic = "force-dynamic";

async function readJson(request: Request): Promise<unknown | null> {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > 4096)) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 4096) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } catch { return null; }
  finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown; }
  catch { return null; }
}

async function owner(): Promise<{ response: NextResponse } | { user: { id: string }; client: Awaited<ReturnType<typeof createClient>> }> {
  const authClient = await createClient();
  const { data, error } = await authClient.auth.getUser();
  if (error || !data.user) return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  if (!isOwnerUserId(data.user.id)) return { response: NextResponse.json({ error: "Owner access required." }, { status: 403 }) };
  return { user: data.user, client: authClient };
}

export async function GET() {
  const auth = await owner();
  if ("response" in auth) return auth.response;
  if (!(await hasOwnerStepUp(auth.client))) return NextResponse.json({ error: "Complete MFA verification before changing commercial settings." }, { status: 403 });
  try {
    const service = createServiceClient();
    const [{ data: plans, error: planError }, { data: versions, error: versionError }] = await Promise.all([
      service.from("commercial_plan_catalog").select("*").order("template_id").order("duration_days"),
      service.from("commercial_plan_versions")
        .select("id,template_id,duration_days,version_number,snapshot,change_reason,created_at")
        .order("created_at", { ascending: false }).limit(100),
    ]);
    if (planError || versionError) return NextResponse.json({ error: "Pricing history is temporarily unavailable." }, { status: 503 });
    const { data: listings,error: listingError } = await service.from("studio_designs").select("id,package,price_overrides,listed,created_at,custom_durations").eq("archived",false);
    if(listingError) return NextResponse.json({error:"Template pricing is unavailable. Apply the listing migration."},{status:503});
    const custom=(listings??[]).flatMap(row=>{const family=(plans??[]).filter(p=>p.template_id==="tpl_"+String(row.package.base).replaceAll("-","_")+"_v1"&&p.is_active);
      if(!family.length)return [];
      const days:number[]=row.custom_durations?Object.keys(row.price_overrides).map(Number):family.map(p=>p.duration_days);
      return days.map(day=>{const p=family.find(p=>p.duration_days===day)??family[0];return {...p,duration_days:day,template_id:"studio_"+row.id,display_name:row.package.name,listing_status:row.listed?"published":"private",listing_created_at:row.created_at,price_inr:row.price_overrides?.[String(day)]??p.price_inr};});});
    return NextResponse.json({ plans: [...(plans??[]),...custom], versions: versions ?? [] }, { headers: { "Cache-Control": "private,no-store" } });
  } catch {
    return NextResponse.json({ error: "Owner pricing service is not configured." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const auth = await owner();
  if ("response" in auth) return auth.response;
  if (!(await hasOwnerStepUp(auth.client))) return NextResponse.json({ error: "Complete MFA verification before changing commercial settings." }, { status: 403 });
  const body = await readJson(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid pricing change." }, { status: 400 });
  const payload = body as Record<string, unknown>;
  const allowed = ["templateId", "durationDays", "priceInr", "reason"];
  if (Object.keys(payload).some((key) => !allowed.includes(key)) ||
    typeof payload.templateId !== "string" ||
    !(/^studio_[0-9a-f-]{36}$/.test(payload.templateId)||[...instant.map(d=>d.id),"tpl_biostudio_v1", "tpl_skillbridge_education_v1", "tpl_rentanything_auto_v1"].includes(payload.templateId)) ||
    typeof payload.durationDays !== "number" || ![3, 7, 15, 30, 90, 180, 365].includes(payload.durationDays) ||
    typeof payload.priceInr !== "number" || !Number.isSafeInteger(payload.priceInr) || payload.priceInr < 1 || payload.priceInr > 10000000 ||
    typeof payload.reason !== "string" || payload.reason.trim().length < 10 || payload.reason.trim().length > 1000) {
    return NextResponse.json({ error: "Provide a valid plan, duration, whole-rupee price and reason (10–1,000 characters)." }, { status: 400 });
  }
  try {
    const service = createServiceClient();
    if(payload.templateId.startsWith("studio_")){
      const {data,error}=await service.rpc("owner_update_studio_price",{p_actor_id:auth.user.id,p_id:payload.templateId.slice(7),p_duration_days:payload.durationDays,p_price_inr:payload.priceInr,p_reason:payload.reason.trim()});
      if(error||data!==true)return NextResponse.json({error:"Template price could not be updated."},{status:409});
      return NextResponse.json({version:true},{headers:{"Cache-Control":"no-store"}});
    }
    const { data, error } = await service.rpc("owner_update_commercial_plan_price", {
      p_actor_id: auth.user.id,
      p_template_id: payload.templateId,
      p_duration_days: payload.durationDays,
      p_price_inr: payload.priceInr,
      p_reason: payload.reason.trim(),
    });
    if (error) {
      const status = error.code === "P0002" ? 404 : error.code === "22023" ? 400 : 409;
      return NextResponse.json({ error: "The price could not be updated. Refresh the pricing centre and try again." }, { status });
    }
    const result = Array.isArray(data) ? data[0] : null;
    if (!result) return NextResponse.json({ error: "The pricing version could not be confirmed." }, { status: 503 });
    return NextResponse.json({ version: result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Owner pricing service is not configured." }, { status: 503 });
  }
}
