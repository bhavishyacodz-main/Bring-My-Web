import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import { classifySupabaseAuthFailure } from "@/lib/supabase/auth-failure";
import { normalizePhoneNumber } from "@/lib/phone";
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE = /^\+[1-9][0-9]{7,14}$/;
const normalizePhone = (value: string) => normalizePhoneNumber(value) ?? "";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const validText = (v: unknown, min: number, max: number): v is string => typeof v === "string" && v.trim().length >= min && v.length <= max;
const validDate = (v: unknown): v is string => { if (typeof v !== "string" || !DATE.test(v)) return false; const date = new Date(v + "T00:00:00Z"); return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === v; };
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const validDateTime = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value));
const validExpiryItem = (value: unknown): boolean => {
  if (!isRecord(value) || typeof value.member_id !== "string" || !UUID.test(value.member_id)
    || !validText(value.member_name,1,100) || typeof value.whatsapp_number !== "string" || !PHONE.test(value.whatsapp_number)
    || typeof value.email !== "string" || value.email.length > 254
    || typeof value.location !== "string" || value.location.length > 160
    || typeof value.whatsapp_consent !== "boolean" || !validDateTime(value.member_created_at)
    || typeof value.membership_id !== "string" || !UUID.test(value.membership_id)
    || typeof value.plan_id !== "string" || !UUID.test(value.plan_id)
    || !(value.payment_id === null || (typeof value.payment_id === "string" && UUID.test(value.payment_id)))
    || !validDate(value.starts_on) || !validDate(value.expires_on) || value.expires_on < value.starts_on
    || !validDateTime(value.membership_created_at) || !Number.isSafeInteger(value.days_remaining)
    || !(Number.isSafeInteger(value.total_count) || (typeof value.total_count === "string" && /^\d+$/.test(value.total_count)))) return false;
  return true;
};
const validCollectionItem = (collection: string, value: unknown): boolean => {
  if (!isRecord(value) || typeof value.id !== "string" || !UUID.test(value.id)) return false;
  if (collection === "members") return validText(value.name,2,100)
    && typeof value.whatsapp_number === "string" && PHONE.test(value.whatsapp_number)
    && typeof value.email === "string" && value.email.length <= 254
    && typeof value.location === "string" && value.location.length <= 160
    && typeof value.whatsapp_general_consent === "boolean"
    && typeof value.whatsapp_marketing_consent === "boolean"
    && (!value.whatsapp_marketing_consent || value.whatsapp_general_consent)
    && validDateTime(value.created_at);
  if (collection === "communications") return typeof value.member_id === "string" && UUID.test(value.member_id)
    && ["welcome","payment_reminder","announcement","holiday","membership_offer","custom"].includes(String(value.message_type))
    && validText(value.message_text,1,1000) && validDateTime(value.recorded_at);
  if (collection === "payments") return typeof value.member_id === "string" && UUID.test(value.member_id)
    && typeof value.plan_id === "string" && UUID.test(value.plan_id)
    && Number.isSafeInteger(value.amount_inr) && Number(value.amount_inr) >= 1 && Number(value.amount_inr) <= 10000000
    && validText(value.plan_name_snapshot,1,100) && Number.isSafeInteger(value.duration_months_snapshot)
    && Number(value.duration_months_snapshot) >= 1 && Number(value.duration_months_snapshot) <= 36
    && ["cash","upi","bank","other"].includes(String(value.payment_method))
    && ["paid","pending","cancelled"].includes(String(value.status))
    && typeof value.note === "string" && value.note.length <= 300
    && validDateTime(value.created_at);
  if (collection === "memberships") return typeof value.member_id === "string" && UUID.test(value.member_id)
    && typeof value.plan_id === "string" && UUID.test(value.plan_id)
    && validDate(value.starts_on) && validDate(value.expires_on) && value.expires_on >= value.starts_on
    && validText(value.plan_name_snapshot,1,100) && Number.isSafeInteger(value.duration_months_snapshot)
    && Number(value.duration_months_snapshot) >= 1 && Number(value.duration_months_snapshot) <= 36
    && validDateTime(value.created_at);
  if (collection === "reminders") return typeof value.member_id === "string" && UUID.test(value.member_id)
    && typeof value.membership_id === "string" && UUID.test(value.membership_id)
    && validText(value.reminder_type,1,40) && validDateTime(value.recorded_at);
  if (collection === "plans") return validText(value.name,2,60)
    && Number.isSafeInteger(value.duration_months) && Number(value.duration_months) >= 1 && Number(value.duration_months) <= 36
    && Number.isSafeInteger(value.price_inr) && Number(value.price_inr) >= 1 && Number(value.price_inr) <= 10000000
    && typeof value.is_active === "boolean";
  return false;
};


export async function GET(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (request.headers.has("origin") && !isSameOriginRequest(request)) return json({ error: "This request origin is not allowed." }, 403);
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) { const failure = classifySupabaseAuthFailure(authError); return json({ error: failure.message }, failure.status); }
  const { siteId } = await context.params;
  if (!UUID.test(siteId)) return json({ error: "The gym identifier is invalid." }, 400);
  const siteCheck = await supabase.from("sites").select("id").eq("id",siteId).eq("user_id",auth.user.id)
    .eq("template_id","tpl_gym_membership_manager_v1").maybeSingle();
  if (siteCheck.error) return json({ error: "Gym access could not be checked." },503);
  if (!siteCheck.data) return json({ error: "This gym workspace is unavailable." },404);
  const url = new URL(request.url);
  const collection = url.searchParams.get("collection");
  const offsetValue = Number(url.searchParams.get("offset") ?? 0);
  const limitValue = Number(url.searchParams.get("limit") ?? 50);
  if (!["members","payments","memberships","reminders","communications","plans","expiring","expired"].includes(String(collection)) ||
    !Number.isSafeInteger(offsetValue) || offsetValue < 0 || offsetValue > 10000 ||
    !Number.isSafeInteger(limitValue) || limitValue < 1 || limitValue > 100) {
    return json({ error: "The requested page is invalid." },400);
  }
  const offset = offsetValue;
  const limit = limitValue;
  if (collection === "expiring" || collection === "expired") {
    const { data, error } = await supabase.rpc("gym_membership_expiry_readonly", {
      p_site_id: siteId,
      p_status: collection,
      p_limit: limit,
      p_offset: offset,
    });
    if (error || !Array.isArray(data)) {
      return json({ error: "Membership expiry records could not be loaded." }, 503);
    }
    const items = data as Array<Record<string, unknown>>;
    if (items.some(item => !validExpiryItem(item))) {
      return json({ error: "Membership expiry records contained invalid data. Refresh and try again." }, 503);
    }
    const membershipIds = items.map(item => item.membership_id as string);
    let reminderMetadataAvailable = true;
    if (membershipIds.length) {
      const { data: reminderMetadata, error: reminderMetadataError } = await supabase.rpc("gym_latest_reminder_metadata_readonly", {
        p_site_id: siteId,
        p_membership_ids: membershipIds,
      });
      if (reminderMetadataError || !Array.isArray(reminderMetadata)) {
        reminderMetadataAvailable = false;
      } else {
        const validMetadata = reminderMetadata.every(row => isRecord(row) && typeof row.membership_id === "string" &&
          UUID.test(row.membership_id) && validDateTime(row.recorded_at));
        if (!validMetadata) {
          reminderMetadataAvailable = false;
        } else {
          const latestByMembership = new Map(reminderMetadata.map(row => [row.membership_id, row.recorded_at]));
          for (const item of items) item.latest_reminder_at = latestByMembership.get(item.membership_id) ?? null;
        }
      }
    }
    let count: number | null = items.length > 0 && typeof items[0].total_count === "number"
      ? items[0].total_count
      : null;
    if (count === null) {
      const { data: summaryRows, error: summaryError } = await supabase.rpc("gym_dashboard_summary_readonly", { p_site_id: siteId });
      const summary = Array.isArray(summaryRows) ? summaryRows[0] : summaryRows;
      const summaryCount = collection === "expiring" ? summary?.expiring_soon : summary?.expired;
      if (!summaryError && Number.isSafeInteger(summaryCount) && summaryCount >= 0) count = summaryCount;
    }
    return json({
      items: items.map(item => ({ ...item, reminder_metadata_available: reminderMetadataAvailable })),
      count, countAvailable: count !== null, offset, limit,
      hasMore: count !== null && offset + items.length < count,
      reminderMetadataAvailable,
    });
  }
  const columns = {
    members: "id,name,whatsapp_number,email,location,whatsapp_consent,whatsapp_general_consent,whatsapp_marketing_consent,created_at",
    payments: "id,member_id,plan_id,amount_inr,plan_name_snapshot,duration_months_snapshot,payment_method,status,note,requested_starts_on,created_at,paid_at,cancelled_at,member:gym_members!gym_payments_member_id_site_id_owner_id_fkey(name),plan:gym_membership_plans!gym_payments_plan_id_site_id_owner_id_fkey(name)",
    memberships: "id,member_id,plan_id,payment_id,starts_on,expires_on,created_at,plan_name_snapshot,duration_months_snapshot",
    reminders: "id,member_id,membership_id,reminder_type,recorded_at",
    communications: "id,member_id,message_type,message_text,recorded_at,member:gym_members!gym_communication_logs_member_id_fkey(name)",
    plans: "id,name,duration_months,price_inr,is_active"
  } as const;
  const table = { members:"gym_members",payments:"gym_payments",memberships:"gym_memberships",reminders:"gym_reminder_logs",communications:"gym_communication_logs",plans:"gym_membership_plans" } as const;
  // The collection is validated against the fixed allowlist above. Keep this dynamic
  // table/projection dispatch at an untyped Supabase boundary so PostgREST does not
  // attempt to parse a union of unrelated table select strings as one query.
  const dynamicSupabase = supabase as unknown as SupabaseClient;
  let query = dynamicSupabase.from(table[collection as keyof typeof table]).select(columns[collection as keyof typeof columns],{count:"exact"})
    .eq("site_id",siteId).eq("owner_id",auth.user.id);
  let paymentSearchTerm: string | null = null;
  if (collection==="payments" && url.searchParams.has("q")) {
    const term=(url.searchParams.get("q")??"").trim();
    if(term.length<1||term.length>80) return json({error:"The payment search must contain 1 to 80 characters."},400);
    paymentSearchTerm=term;
    const {data:matchedRows,error:searchError}=await supabase.rpc("gym_payment_search_ids",{
      p_site_id:siteId,p_query:term,p_offset:offset,p_limit:limit,
      p_status:url.searchParams.get("status"),p_payment_method:url.searchParams.get("paymentMethod"),
      p_from:url.searchParams.get("from"),p_to:url.searchParams.get("to"),
      p_member_id:url.searchParams.get("memberId"),p_reference:url.searchParams.get("reference"),
      p_member_name:url.searchParams.get("memberName"),p_plan_name:url.searchParams.get("planName"),
    });
    if(searchError||!Array.isArray(matchedRows))
      return json({error:"Payment search could not be verified. Refine the search and try again."},503);
    const matchedIds=matchedRows.map(row=>isRecord(row)?row.payment_id:row);
    if(matchedIds.some(id=>typeof id!=="string"||!UUID.test(id)))
      return json({error:"Payment search returned invalid references. Refresh and try again."},503);
    if(matchedIds.length>limit) return json({error:"Payment search returned too many records for this page. Refresh and try again."},503);
    if(matchedIds.length) query=query.in("id",matchedIds as string[]);
    else query=query.eq("id","00000000-0000-0000-0000-000000000000");
  }
  if (collection==="plans") {
    const includeInactive=url.searchParams.get("includeInactive");
    if(includeInactive!==null&&includeInactive!=="true"&&includeInactive!=="false")
      return json({error:"The plan status filter is invalid."},400);
    if(includeInactive!=="true") {
      // The shared catalogue is active-only; owners opt in to inactive plans explicitly.
      if (collection==="plans") query=query.eq("is_active",true);
    }
  }
  if (collection==="memberships" && url.searchParams.has("memberId")) {
    const memberId=url.searchParams.get("memberId");
    if(!memberId||!UUID.test(memberId)) return json({error:"The member identifier is invalid."},400);
    query=query.eq("member_id",memberId);
  }
  if (collection==="payments") {
    if (url.searchParams.has("memberId")) {
      const memberId=url.searchParams.get("memberId");
      if(!memberId||!UUID.test(memberId)) return json({error:"The member identifier is invalid."},400);
      query=query.eq("member_id",memberId);
    }
    if (url.searchParams.has("status")) {
      const status=url.searchParams.get("status");
      if(!status||!["paid","pending","cancelled"].includes(status)) return json({error:"The payment status filter is invalid."},400);
      query=query.eq("status",status);
    }
    if (url.searchParams.has("paymentMethod")) {
      const method=url.searchParams.get("paymentMethod");
      if(!method||!["cash","upi","bank","other"].includes(method)) return json({error:"The payment method filter is invalid."},400);
      query=query.eq("payment_method",method);
    }
    const from=url.searchParams.get("from");
    const to=url.searchParams.get("to");
    if ((from!==null&&!validDate(from))||(to!==null&&!validDate(to))||(from&&to&&from>to))
      return json({error:"The payment date range is invalid."},400);
    if(from||to) {
      const start=from?new Date(from+"T00:00:00+05:30").toISOString():null;
      const end=to?new Date(to+"T00:00:00+05:30"):null;
      if(end) end.setUTCDate(end.getUTCDate()+1);
      const endExclusive=end?.toISOString()??null;
      const ranges=(column:string)=>[
        ...(start?[column+".gte."+start]:[]),
        ...(endExclusive?[column+".lt."+endExclusive]:[]),
      ].join(",");
      query=query.or([
        "and(status.eq.paid,"+ranges("paid_at")+")",
        "and(status.eq.cancelled,"+ranges("cancelled_at")+")",
        "and(status.eq.pending,"+ranges("created_at")+")",
      ].join(","));
    }
    if (url.searchParams.has("reference")) {
      const reference=url.searchParams.get("reference");
      if(!reference||!UUID.test(reference)) return json({error:"The payment reference is invalid."},400);
      query=query.eq("id",reference);
    }
    for (const [parameter, column, label] of [
      ["memberName","member.name","member name"],
      ["planName","plan.name","plan name"],
    ] as const) {
      if (url.searchParams.has(parameter)) {
        const term=(url.searchParams.get(parameter)??"").replace(/[\\%_(),]/g," ").trim();
        if(term.length<1||term.length>80) return json({error:"The payment "+label+" search is invalid."},400);
        query=query.ilike(column,"%"+term+"%");
      }
    }
  }
  if (collection==="members") {
    const rawTerm=url.searchParams.get("q")??"";
    if(rawTerm.length>80) return json({error:"Member search must be 80 characters or fewer."},400);
    const term=rawTerm.replace(/[^\p{L}\p{N}@._+ -]/gu," ").trim();
    const phoneTerm = term.replace(/\D/g,"");
    if(term) {
      const filters = ["name.ilike.%"+term+"%","email.ilike.%"+term+"%"];
      if(phoneTerm) filters.push("whatsapp_number.ilike.%"+phoneTerm+"%");
      else filters.push("whatsapp_number.ilike.%"+term+"%");
      query=query.or(filters.join(","));
    }
  }
  const orderColumn = collection==="members"?"created_at":collection==="payments"?"created_at":collection==="memberships"?"created_at":collection==="reminders"?"recorded_at":collection==="communications"?"recorded_at":"duration_months";
  if (collection==="plans") {
    query=query.order("duration_months",{ascending:true}).order("price_inr",{ascending:true}).order("name",{ascending:true}).order("id",{ascending:true});
  } else {
    query=query.order(orderColumn,{ascending:false}).order("id",{ascending:false});
  }
  const pageOffset=collection==="payments"&&paymentSearchTerm!==null?0:offset;
  const {data,error,count}=await query.range(pageOffset,pageOffset+limit-1);
  if(error) return json({error:"The requested gym records could not be loaded."},503);
  let items: unknown[] = collection === "payments"
    ? (data ?? []).map((value) => {
      const payment = value as unknown as Record<string, unknown>;
      const relation = (item: unknown) => Array.isArray(item) ? item[0] ?? null : item ?? null;
      return { ...payment, member: relation(payment.member), plan: relation(payment.plan) };
    })
    : (data ?? []) as unknown[];
  const invalidRecordCount=items.filter(item => !validCollectionItem(String(collection), item)).length;
  if (invalidRecordCount > 0) {
    console.error("[gym-manager] invalid collection response", {siteId,collection,invalidRecordCount,pageSize:items.length});
    return json({ error: "The requested gym records contained invalid data. Refresh and try again." }, 503);
  }
  if (collection === "communications" && items.length) {
    items = items.map(item => { const row = item as Record<string, unknown>; const relation = Array.isArray(row.member) ? row.member[0] : row.member; return { ...row, member_name: isRecord(relation) && typeof relation.name === "string" ? relation.name : null }; });
  }
  if (collection === "reminders" && items.length) {
    const reminderRows = items as Array<{ member_id: string }>;
    const memberIds = [...new Set(reminderRows.map(item => item.member_id))];
    const { data: memberNames, error: memberNamesError } = await supabase.from("gym_members")
      .select("id,name").eq("site_id",siteId).eq("owner_id",auth.user.id).in("id",memberIds);
    if (memberNamesError || !Array.isArray(memberNames)) {
      items = reminderRows.map(item => ({ ...item, member_name: null, member_name_available: false }));
    } else {
      const nameByMember = new Map(memberNames.filter(member => typeof member.id === "string" && UUID.test(member.id) && typeof member.name === "string")
        .map(member => [member.id, member.name]));
      items = reminderRows.map(item => ({
        ...item, member_name: nameByMember.get(item.member_id) ?? null,
        member_name_available: nameByMember.has(item.member_id),
      }));
    }
  }
  if (collection === "members" && items.length) {
    const memberRows = items as unknown as Array<{ id: string }>;
    const { data: summaries, error: summaryError } = await supabase.rpc("gym_member_latest_memberships_readonly", {
      p_site_id: siteId,
      p_member_ids: memberRows.map(member => member.id),
    });
    const validSummaries = Array.isArray(summaries) && summaries.every(summary =>
      isRecord(summary) && typeof summary.member_id === "string" && UUID.test(summary.member_id) &&
      typeof summary.membership_id === "string" && UUID.test(summary.membership_id) &&
      typeof summary.plan_id === "string" && UUID.test(summary.plan_id) &&
      validDate(summary.starts_on) && validDate(summary.expires_on) && summary.expires_on >= summary.starts_on &&
      validDateTime(summary.created_at) && Number.isSafeInteger(summary.membership_count) && Number(summary.membership_count) >= 1 &&
      (summary.plan_name_snapshot === null || typeof summary.plan_name_snapshot === "string") &&
      (summary.duration_months_snapshot === null || (Number.isSafeInteger(summary.duration_months_snapshot) &&
        Number(summary.duration_months_snapshot) >= 1 && Number(summary.duration_months_snapshot) <= 36)));
    if (summaryError || !validSummaries) {
      items = memberRows.map(member => ({ ...member, membership_summary: null, membership_summary_available: false }));
    } else {
      const summaryByMember = new Map(summaries.map(summary => [summary.member_id, summary]));
      items = memberRows.map(member => ({
        ...member,
        membership_summary: summaryByMember.get(member.id) ?? null,
        membership_summary_available: true,
      }));
    }
  }
  if (collection === "payments") {
    const {data:summaryData,error:summaryError}=await supabase.rpc("gym_payment_filtered_summary_readonly",{
      p_site_id:siteId,
      p_status:url.searchParams.get("status"),
      p_payment_method:url.searchParams.get("paymentMethod"),
      p_from:url.searchParams.get("from"),
      p_to:url.searchParams.get("to"),
      p_member_id:url.searchParams.get("memberId"),
      p_reference:url.searchParams.get("reference"),
      p_member_name:url.searchParams.get("memberName"),
      p_plan_name:url.searchParams.get("planName"),
      p_query:paymentSearchTerm,
    });
    const summary=Array.isArray(summaryData)?summaryData[0]:summaryData;
    if(summaryError||!isRecord(summary)||
      !Number.isSafeInteger(summary.total_count)||Number(summary.total_count)<0||
      !Number.isSafeInteger(summary.paid_total_inr)||Number(summary.paid_total_inr)<0||
      !Number.isSafeInteger(summary.pending_total_inr)||Number(summary.pending_total_inr)<0||
      !Number.isSafeInteger(summary.cancelled_total_inr)||Number(summary.cancelled_total_inr)<0)
      return json({error:"Filtered payment totals could not be verified. Refresh and try again."},503);
    const totalCount=Number(summary.total_count);
    return json({items,count:totalCount,countAvailable:true,offset,limit,hasMore:offset+items.length<totalCount,
      financialTotals:{paidInr:Number(summary.paid_total_inr),pendingInr:Number(summary.pending_total_inr),
        cancelledInr:Number(summary.cancelled_total_inr),count:totalCount}});
  }
  return json({items,count:count??null,countAvailable:count!==null,offset,limit,hasMore:count===null?null:offset+items.length<count});
}

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) return json({ error: "This request origin is not allowed." }, 403);
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) { const failure = classifySupabaseAuthFailure(authError); return json({ error: failure.message }, failure.status); }
  const { siteId } = await context.params;
  if (!UUID.test(siteId)) return json({ error: "The gym identifier is invalid." }, 400);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) return json({ error: "A JSON request is required." }, 415);
  const bounded = await readBoundedRequestText(request, 8192);
  if (!bounded.ok) return json({ error: "A valid request under 8 KB is required." }, bounded.status);
  let parsed: unknown; try { parsed = JSON.parse(bounded.text); } catch { return json({ error: "A valid JSON request is required." }, 400); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "The request is invalid." }, 400);
  const body = parsed as Record<string, unknown>;
  const allowedActions = new Set(["get_payment_request_key","complete_payment_request","save_profile","save_plan","toggle_plan","add_member","update_member","preview_payment","record_payment","cancel_payment","confirm_payment","log_communication","log_reminder"]);
  if (typeof body.action !== "string" || !allowedActions.has(body.action)) return json({ error: "Choose a valid Gym Manager action." }, 400);
  const { data: site, error: siteError } = await supabase.from("sites").select("id")
    .eq("id", siteId).eq("user_id", auth.user.id).eq("template_id", "tpl_gym_membership_manager_v1").maybeSingle();
  if (siteError) return json({ error: "Gym access could not be checked." }, 503);
  if (!site) return json({ error: "This gym workspace is unavailable." }, 404);
  const deletionRequest = await supabase.from("site_deletion_requests").select("site_id")
    .eq("site_id", siteId).eq("owner_id", auth.user.id).eq("status", "pending").maybeSingle();
  if (deletionRequest.error) return json({ error: "Website deletion status could not be checked." }, 503);
  if (deletionRequest.data) return json({ error: "A website deletion request is pending. Cancel it from My Sites before making changes." }, 409);
  const isPaymentRecovery = body.action === "get_payment_request_key" || body.action === "complete_payment_request";
  if (!isPaymentRecovery) {
    const { data: allowed, error: accessError } = await supabase.rpc("gym_owner_write_allowed", { p_site_id: siteId });
    if (accessError) return json({ error: "Gym access could not be verified." }, 503);
    if (allowed !== true) return json({ error: "Active Gym Manager access is required." }, 402);
  }
  try {
    if (body.action === "get_payment_request_key") {
      if (Object.keys(body).some(k => !["action","fingerprint"].includes(k)) ||
        typeof body.fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(body.fingerprint)) {
        return json({error:"The payment recovery fingerprint is invalid."},400);
      }
      const {data,error}=await supabase.rpc("gym_get_payment_request_key",{
        p_site_id:siteId,p_fingerprint:body.fingerprint,
      });
      if(error) throw error;
      if(typeof data!=="string"||!UUID.test(data)) return json({error:"A recoverable payment request key could not be prepared."},503);
      return json({ok:true,idempotencyKey:data});
    }
    if (body.action === "complete_payment_request") {
      if (Object.keys(body).some(k => !["action","fingerprint","idempotencyKey"].includes(k)) ||
        typeof body.fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(body.fingerprint) ||
        typeof body.idempotencyKey !== "string" || !UUID.test(body.idempotencyKey)) {
        return json({error:"The payment recovery completion details are invalid."},400);
      }
      const {data,error}=await supabase.rpc("gym_complete_payment_request",{
        p_site_id:siteId,p_fingerprint:body.fingerprint,p_idempotency_key:body.idempotencyKey,
      });
      if(error) throw error;
      if(data!==true) return json({error:"The payment record could not be verified for recovery cleanup."},503);
      return json({ok:true});
    }
    if (body.action === "save_profile") {
      if (Object.keys(body).some(k => !["action","gymName","whatsappNumber","email","location"].includes(k)) ||
        !validText(body.gymName,2,100) || !validText(body.whatsappNumber,9,16) || !PHONE.test(normalizePhone(body.whatsappNumber)) ||
        !(body.email === undefined || (typeof body.email === "string" && (body.email.trim() === "" || (validText(body.email.trim(),3,254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()))))) || !validText(body.location,2,160))
        return json({ error: "Enter a gym name, valid WhatsApp number and location. Email is optional." },400);
      const {data,error}=await supabase.rpc("gym_setup_workspace",{
        p_site_id:siteId,p_gym_name:body.gymName.trim(),p_whatsapp_number:normalizePhone(body.whatsappNumber),
        p_email:typeof body.email==="string"?body.email.trim().toLowerCase():"",p_location:body.location.trim()
      });
      if(error) throw error;
      const profile=data as unknown;
      if(!isRecord(profile)||profile.site_id!==siteId||typeof profile.gym_name!=="string"||
        typeof profile.whatsapp_number!=="string"||!PHONE.test(profile.whatsapp_number)||
        typeof profile.email!=="string"||typeof profile.location!=="string")
        return json({error:"The saved gym profile could not be verified. Refresh before continuing."},503);
      return json({ok:true,profile});
    }
    if (body.action === "save_plan") {
      if(Object.keys(body).some(k=>!["action","name","durationMonths","priceInr"].includes(k)) ||
        !validText(body.name,2,60) || !Number.isInteger(body.durationMonths) || Number(body.durationMonths)<1 || Number(body.durationMonths)>36 ||
        !Number.isSafeInteger(body.priceInr) || Number(body.priceInr)<1 || Number(body.priceInr)>10000000)
        return json({error:"Enter a plan name, duration and valid price."},400);
      const {data,error}=await supabase.from("gym_membership_plans").insert({
        site_id:siteId,owner_id:auth.user.id,name:body.name.trim(),duration_months:Number(body.durationMonths),price_inr:Number(body.priceInr),is_active:true
      }).select("id,name,duration_months,price_inr,is_active").single();
      if(error?.code==="23505") return json({error:"A membership plan with that name already exists."},409);
      if(error) throw error; return json({ok:true,plan:data});
    }
    if (body.action === "toggle_plan") {
      if(Object.keys(body).some(k=>!["action","planId","active"].includes(k))||typeof body.planId!=="string"||!UUID.test(body.planId)||typeof body.active!=="boolean") return json({error:"The plan update is invalid."},400);
      const {data,error}=await supabase.from("gym_membership_plans").update({is_active:body.active}).eq("id",body.planId).eq("site_id",siteId).eq("owner_id",auth.user.id).select("id").maybeSingle();
      if(error?.code==="23505" && error.message.includes("gym_membership_plans_active_name_unique"))
        return json({error:"Another active plan already uses this name. Rename one of the plans or disable the other plan before enabling this one."},409);
      if(error) throw error; if(!data) return json({error:"The membership plan no longer exists."},404); return json({ok:true});
    }
    if (body.action === "add_member" || body.action === "update_member") {
      const allowed=["action","memberId","name","whatsappNumber","email","location","whatsappConsent","whatsappGeneralConsent","whatsappMarketingConsent"];
      const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
      const location=typeof body.location==="string"?body.location.trim():"";
      if(Object.keys(body).some(k=>!allowed.includes(k)) || !validText(body.name,2,100) ||
        !validText(body.whatsappNumber,9,16)||!PHONE.test(normalizePhone(body.whatsappNumber))||
        !(email===""||(validText(email,3,254)&&/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)))||
        !(location===""||validText(location,2,160))||typeof body.whatsappConsent!=="boolean"||typeof body.whatsappGeneralConsent!=="boolean"||typeof body.whatsappMarketingConsent!=="boolean"||(body.whatsappMarketingConsent&&!body.whatsappGeneralConsent))
        return json({error:"Enter a name and valid WhatsApp number. Email and location are optional; WhatsApp permissions are separate."},400);
      const normalizedPhone=normalizePhone(body.whatsappNumber);
      if(body.action==="update_member"&&(typeof body.memberId!=="string"||!UUID.test(body.memberId)))
        return json({error:"The member identifier is invalid."},400);
      if(body.action==="update_member"){
        const {data:previous,error:previousError}=await supabase.from("gym_members")
          .select("whatsapp_number,whatsapp_consent_at,whatsapp_general_consent_at,whatsapp_marketing_consent_at")
          .eq("id",body.memberId).eq("site_id",siteId).eq("owner_id",auth.user.id).maybeSingle();
        if(previousError) throw previousError;
        if(!previous) return json({error:"The member no longer exists."},404);
        if(previous.whatsapp_number !== normalizedPhone &&
          (body.whatsappConsent||body.whatsappGeneralConsent||body.whatsappMarketingConsent))
          return json({error:"The WhatsApp number changed. Save it first, then obtain consent again before enabling WhatsApp messages."},409);
        const {data,error}=await supabase.rpc("gym_update_member",{
          p_site_id:siteId,p_member_id:body.memberId,p_name:body.name.trim(),
          p_whatsapp_number:normalizedPhone,p_email:email,
          p_location:location,p_whatsapp_consent:body.whatsappConsent,
          p_whatsapp_general_consent:body.whatsappGeneralConsent,
          p_whatsapp_marketing_consent:body.whatsappMarketingConsent,
        });
        if(error?.code==="23505") return json({error:"That WhatsApp number is already used by another member."},409);
        if(error?.code==="22023" && String(error.message??"").includes("changed WhatsApp number"))
          return json({error:"The WhatsApp number changed. Save it first, then obtain consent again before enabling WhatsApp messages."},409);
        if(error?.code==="22023") return json({error:"Complete all required fields. WhatsApp reminders are optional."},400);
        if(error) throw error;
        if(!data) return json({error:"The member no longer exists."},404);
        const member=Array.isArray(data)?data[0]:data;
        if(!member||typeof member.id!=="string"||!UUID.test(member.id)||member.id!==body.memberId||
          typeof member.name!=="string"||typeof member.whatsapp_number!=="string"||
          typeof member.email!=="string"||typeof member.location!=="string"||
          typeof member.whatsapp_consent!=="boolean"||typeof member.whatsapp_general_consent!=="boolean"||
          typeof member.whatsapp_marketing_consent!=="boolean")
          return json({error:"The updated member could not be verified. Refresh the member list."},503);
        return json({ok:true,member,consentTimestamps:{
          whatsapp: previous.whatsapp_number === normalizedPhone ? previous.whatsapp_consent_at : null,
          general: previous.whatsapp_number === normalizedPhone ? previous.whatsapp_general_consent_at : null,
          marketing: previous.whatsapp_number === normalizedPhone ? previous.whatsapp_marketing_consent_at : null,
        }});
      }
      const now = new Date().toISOString();
      const values={name:body.name.trim(),whatsapp_number:normalizedPhone,email,
        location,whatsapp_consent:body.whatsappConsent,whatsapp_consent_at:body.whatsappConsent?now:null,
        whatsapp_general_consent:body.whatsappGeneralConsent,whatsapp_general_consent_at:body.whatsappGeneralConsent?now:null,
        whatsapp_marketing_consent:body.whatsappMarketingConsent,whatsapp_marketing_consent_at:body.whatsappMarketingConsent?now:null,updated_at:now};
      const {data,error}=await supabase.from("gym_members").insert({...values,site_id:siteId,owner_id:auth.user.id,created_at:now})
        .select("id,name,whatsapp_number,email,location,whatsapp_consent,whatsapp_general_consent,whatsapp_marketing_consent,created_at").single();
      if(error?.code==="23505") {
        const recovered=await supabase.from("gym_members")
          .select("id,name,whatsapp_number,email,location,whatsapp_consent,whatsapp_general_consent,whatsapp_marketing_consent,created_at")
          .eq("site_id",siteId).eq("owner_id",auth.user.id).eq("whatsapp_number",normalizedPhone)
          .eq("name",values.name).eq("email",values.email).eq("location",values.location).maybeSingle();
        if(recovered.error) throw recovered.error;
        if(recovered.data) return json({ok:true,recovered:true,member:recovered.data});
        return json({error:"This WhatsApp number is already registered with this gym using different member details."},409);
      }
      if(error) throw error; return json({ok:true,member:data},201);
    }
    if(body.action==="preview_payment"){
      if(Object.keys(body).some(k=>!["action","memberId","planId","startsOn","paymentId"].includes(k)) || (body.paymentId!==undefined&&body.paymentId!==null&&(typeof body.paymentId!=="string"||!UUID.test(body.paymentId))) || typeof body.memberId!=="string"||!UUID.test(body.memberId)||
        typeof body.planId!=="string"||!UUID.test(body.planId)||
        (body.startsOn!==undefined&&body.startsOn!==null&&body.startsOn!==""&&!validDate(body.startsOn)))
        return json({error:"Choose a valid member, plan and start date."},400);
      const {data,error}=await supabase.rpc("gym_preview_payment_period",{
        p_site_id:siteId,
        p_member_id:body.memberId,
        p_plan_id:body.planId,
        p_starts_on:body.startsOn||null,
        p_payment_id:body.paymentId??null,
      });
      if(error) throw error;
      const preview=Array.isArray(data)?data[0]:data;
      if(!preview||!validDate(preview.starts_on)||!validDate(preview.expires_on)||preview.expires_on<preview.starts_on||
        (preview.current_expires_on!==null&&!validDate(preview.current_expires_on))||
        !Number.isSafeInteger(preview.amount_inr)||preview.amount_inr<1||
        !Number.isSafeInteger(preview.duration_months)||preview.duration_months<1||preview.duration_months>36)
        return json({error:"The server could not calculate the membership period. Refresh and try again."},503);
      return json({ok:true,preview});
    }
    if(body.action==="record_payment"){
      if(Object.keys(body).some(k=>!["action","memberId","planId","idempotencyKey","paymentMethod","status","startsOn","note","expectedStartsOn","expectedExpiresOn","expectedAmountInr","expectedDurationMonths"].includes(k))||
        typeof body.memberId!=="string"||!UUID.test(body.memberId)||typeof body.planId!=="string"||!UUID.test(body.planId)||
        typeof body.idempotencyKey!=="string"||!UUID.test(body.idempotencyKey)||
        !["cash","upi","bank","other"].includes(String(body.paymentMethod))||!["paid","pending"].includes(String(body.status))||
        (body.startsOn!==null&&body.startsOn!==""&&!validDate(body.startsOn))||(body.note!==undefined&&(typeof body.note!=="string"||body.note.length>300)))
        return json({error:"The payment details or request key are invalid."},400);
      if(body.status==="paid"){
        if(!validDate(body.expectedStartsOn)||!validDate(body.expectedExpiresOn)||!Number.isSafeInteger(body.expectedAmountInr)||
          Number(body.expectedAmountInr)<1||Number(body.expectedAmountInr)>10000000)
          return json({error:"Preview the server-calculated membership dates and valid amount before confirming payment."},400);
        const {data,error}=await supabase.rpc("gym_record_payment_with_period",{
          p_site_id:siteId,p_member_id:body.memberId,p_plan_id:body.planId,
          p_payment_method:body.paymentMethod,p_starts_on:body.startsOn||null,
          p_note:body.note??"",p_idempotency_key:body.idempotencyKey,
          p_expected_starts_on:body.expectedStartsOn,p_expected_expires_on:body.expectedExpiresOn,
        p_expected_amount_inr:body.expectedAmountInr,
        });
        if(error) throw error;
        const row=Array.isArray(data)?data[0]:data;
        if(!row||typeof row.payment_id!=="string"||!UUID.test(row.payment_id)||
          typeof row.membership_id!=="string"||!UUID.test(row.membership_id)||
          !validDate(row.starts_on)||!validDate(row.expires_on)||
          !Number.isSafeInteger(row.amount_inr)||row.amount_inr!==body.expectedAmountInr)
          return json({error:"The confirmed payment period could not be verified. Check payment history before retrying."},503);
        return json({ok:true,paymentId:row.payment_id,membershipId:row.membership_id,
          startsOn:row.starts_on,expiresOn:row.expires_on,amountInr:row.amount_inr});
      }
      if(!Number.isSafeInteger(body.expectedAmountInr)||Number(body.expectedAmountInr)<1||Number(body.expectedAmountInr)>10000000||
        !validDate(body.expectedStartsOn)||!validDate(body.expectedExpiresOn)||body.expectedExpiresOn<body.expectedStartsOn||
        !Number.isSafeInteger(body.expectedDurationMonths)||Number(body.expectedDurationMonths)<1||Number(body.expectedDurationMonths)>36)
        return json({error:"Preview the current plan price, duration and membership dates before recording a pending payment."},400);
      const {data,error}=await supabase.rpc("gym_record_payment",{p_site_id:siteId,p_member_id:body.memberId,p_plan_id:body.planId,
        p_payment_method:body.paymentMethod,p_status:body.status,p_starts_on:body.startsOn||null,p_note:body.note??"",
        p_idempotency_key:body.idempotencyKey,p_expected_amount_inr:body.expectedAmountInr,
        p_expected_starts_on:body.expectedStartsOn,p_expected_expires_on:body.expectedExpiresOn,
        p_expected_duration_months:body.expectedDurationMonths});
      if(error?.code==="23505") return json({error:"This member already has a pending payment for this plan. Confirm or cancel the existing payment before creating another."},409);
      if(error) throw error;
      if(typeof data!=="string"||!UUID.test(data)) return json({error:"The payment record could not be confirmed. Refresh the page before retrying."},503);
      return json({ok:true,paymentId:data});
    }
    if(body.action==="cancel_payment"){
      if(typeof body.paymentId!=="string"||!UUID.test(body.paymentId))
        return json({error:"The payment identifier is invalid."},400);
      const {data,error}=await supabase.rpc("gym_cancel_pending_payment",{p_site_id:siteId,p_payment_id:body.paymentId});
      if(error) throw error;
      if(data!==true) return json({error:"The pending payment could not be cancelled. Refresh payment history."},409);
      const {data:payment,error:paymentError}=await supabase.from("gym_payments")
        .select("id,status,cancelled_at").eq("id",body.paymentId).eq("site_id",siteId).eq("owner_id",auth.user.id).maybeSingle();
      if(paymentError||!payment||payment.status!=="cancelled"||typeof payment.cancelled_at!=="string")
        return json({error:"The payment was cancelled, but its server timestamp could not be confirmed. Refresh payment history."},503);
      return json({ok:true,payment});
    }
    if(body.action==="confirm_payment"){
      if(typeof body.paymentId!=="string"||!UUID.test(body.paymentId)||
        (body.startsOn!==null&&body.startsOn!==""&&!validDate(body.startsOn))||
        !validDate(body.expectedStartsOn)||!validDate(body.expectedExpiresOn)||!Number.isSafeInteger(body.expectedAmountInr))
        return json({error:"Review the server-calculated membership period before confirming this payment."},400);
      const {data,error}=await supabase.rpc("gym_confirm_payment_with_period",{
        p_site_id:siteId,
        p_payment_id:body.paymentId,
        p_starts_on:body.startsOn||null,
        p_expected_starts_on:body.expectedStartsOn,
        p_expected_expires_on:body.expectedExpiresOn,
        p_expected_amount_inr:body.expectedAmountInr,
      });
      if(error) throw error;
      const row=Array.isArray(data)?data[0]:data;
      if(!row||typeof row.membership_id!=="string"||!UUID.test(row.membership_id)||
        !validDate(row.starts_on)||!validDate(row.expires_on)||
        !Number.isSafeInteger(row.amount_inr)||row.amount_inr!==body.expectedAmountInr)
        return json({error:"The membership activation could not be confirmed. Check payment history before retrying."},503);
      return json({ok:true,membershipId:row.membership_id,startsOn:row.starts_on,expiresOn:row.expires_on});
    }
    if(body.action==="log_communication"){
      const allowedTypes=["welcome","payment_reminder","announcement","holiday","membership_offer","custom"];
      if(Object.keys(body).some(k=>!["action","memberId","messageType","messageText","idempotencyKey"].includes(k))||
        typeof body.memberId!=="string"||!UUID.test(body.memberId)||
        typeof body.messageType!=="string"||!allowedTypes.includes(body.messageType)||
        typeof body.idempotencyKey!=="string"||!UUID.test(body.idempotencyKey)||!validText(body.messageText,1,1000))
        return json({error:"The WhatsApp communication details are invalid."},400);
      const {data:member,error:memberError}=await supabase.from("gym_members")
        .select("whatsapp_consent,whatsapp_general_consent,whatsapp_marketing_consent,whatsapp_number")
        .eq("id",body.memberId).eq("site_id",siteId).eq("owner_id",auth.user.id).maybeSingle();
      if(memberError) throw memberError;
      if(!member) return json({error:"The selected member is unavailable."},404);
      if(!member.whatsapp_general_consent) return json({error:"General WhatsApp communication consent is required."},403);
      if(["membership_offer","custom"].includes(String(body.messageType))&&!member.whatsapp_marketing_consent)
        return json({error:"Separate promotional WhatsApp consent is required for membership offers."},403);
      if(body.messageType==="payment_reminder") {
        const {data:pendingPayment,error:paymentError}=await supabase.from("gym_payments").select("id").eq("site_id",siteId)
          .eq("owner_id",auth.user.id).eq("member_id",body.memberId).eq("status","pending").limit(1);
        if(paymentError) throw paymentError;
        if(!pendingPayment?.length) return json({error:"There is no pending payment for this member."},409);
      }
      let {data,error}=await supabase.from("gym_communication_logs").insert({
        site_id:siteId,owner_id:auth.user.id,member_id:body.memberId,
        message_type:body.messageType,message_text:body.messageText.trim(),idempotency_key:body.idempotencyKey,
      }).select("id,member_id,message_type,message_text,recorded_at").single();
      if(error?.code==="23505") {
        const existing=await supabase.from("gym_communication_logs").select("id,member_id,message_type,message_text,recorded_at")
          .eq("owner_id",auth.user.id).eq("idempotency_key",body.idempotencyKey).maybeSingle();
        if(existing.error) throw existing.error;
        if(!existing.data||existing.data.member_id!==body.memberId||existing.data.message_type!==body.messageType||existing.data.message_text!==body.messageText.trim())
          return json({error:"This communication request key was already used for a different message."},409);
        data=existing.data; error=null;
      }
      if(error) throw error;
      if(!data||!UUID.test(data.id)||data.member_id!==body.memberId||data.message_type!==body.messageType||data.message_text!==body.messageText.trim()||
        typeof data.recorded_at!=="string"||!Number.isFinite(Date.parse(data.recorded_at)))
        return json({error:"The communication history could not be confirmed."},503);
      return json({ok:true,communication:data});
    }
    if(body.action==="log_reminder"){
      if(Object.keys(body).some(k=>!["action","memberId","membershipId","reminderType","idempotencyKey"].includes(k))||
        typeof body.memberId!=="string"||!UUID.test(body.memberId)||
        typeof body.membershipId!=="string"||!UUID.test(body.membershipId)||
        typeof body.idempotencyKey!=="string"||!UUID.test(body.idempotencyKey)||body.reminderType!=="manual")
        return json({error:"The manual reminder details are invalid. Refresh the membership list and try again."},400);
      const {data,error}=await supabase.rpc("gym_log_manual_reminder",{p_site_id:siteId,p_member_id:body.memberId,
        p_membership_id:body.membershipId,p_idempotency_key:body.idempotencyKey});
      if(error) throw error;
      const record=Array.isArray(data)?data[0]:data;
      if(!record||typeof record.id!=="string"||!UUID.test(record.id)||
        record.member_id!==body.memberId||record.membership_id!==body.membershipId||
        record.reminder_type!=="manual"||typeof record.recorded_at!=="string"||!Number.isFinite(Date.parse(record.recorded_at)))
        return json({error:"The reminder activity could not be confirmed. Check reminder history before retrying."},503);
      return json({ok:true,reminderId:record.id,reminder:record});
    }
    return json({error:"This Gym Manager action is not supported."},400);
  } catch(error) {
    const code=(error as {code?:string})?.code;
    console.error("[gym-manager] action failed",{siteId,userId:auth.user.id,action:body.action,code});
    if(code==="42501") return json({error:"Active Gym Manager access, required consent, and a website not pending deletion are required for this action."},403);
    if(code==="22023") return json({error:"The selected dates or details are not valid for this action."},400);
    if(code==="P0002") return json({error:"The selected member, payment or plan is unavailable."},404);
    if(code==="23505") return json({error:"This record already exists."},409);
    if(code==="23P01") return json({error:(error as {message?:string})?.message??"The selected membership dates overlap an existing membership."},409);
    if(code==="40001") return json({error:(error as {message?:string})?.message??"Membership dates changed. Preview the updated period before confirming."},409);
    return json({error:"That change could not be saved. Check the details and try again."},500);
  }
}
