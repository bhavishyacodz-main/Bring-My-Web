import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic="force-dynamic";

export async function GET(request: Request){
  const supabase=await createClient();
  const {data:auth,error:authError}=await supabase.auth.getUser();
  if(authError){
    const expired=authError.status===401;
    return NextResponse.json({
      error:expired?"Your sign-in session has expired. Sign in again to view payment history.":"Billing history authentication is temporarily unavailable.",
      code:expired?"SESSION_EXPIRED":"AUTH_UNAVAILABLE",
    },{status:expired?401:503,headers:{"Cache-Control":"no-store"}});
  }
  if(!auth.user)return NextResponse.json({error:"Authentication required.",code:"SESSION_REQUIRED"},{status:401,headers:{"Cache-Control":"no-store"}});
  const url = new URL(request.url);
  const requestedLimit = Number(url.searchParams.get("limit") ?? 25);
  const cursorValue = url.searchParams.get("cursor");
  if (!Number.isSafeInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 100) {
    return NextResponse.json({error:"The payment-history page size is invalid."},{status:400});
  }
  let cursor: { createdAt: string; id: string } | null = null;
  if (cursorValue) {
    if (cursorValue.length > 512) return NextResponse.json({error:"The payment-history cursor is invalid."},{status:400});
    try {
      const parsed = JSON.parse(Buffer.from(cursorValue, "base64url").toString("utf8")) as Record<string, unknown>;
      if (typeof parsed.createdAt !== "string" || !Number.isFinite(Date.parse(parsed.createdAt)) ||
          typeof parsed.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsed.id)) {
        throw new Error("INVALID_CURSOR");
      }
      cursor = { createdAt: parsed.createdAt, id: parsed.id };
    } catch {
      return NextResponse.json({error:"The payment-history cursor is invalid."},{status:400});
    }
  }
  let historyQuery = supabase.from("billing_orders")
    .select("id,site_id,site_name_snapshot,site_name_snapshot_source,template_id,duration_days,base_price_inr,discount_percent,amount_due_inr,currency,status,razorpay_payment_id,created_at,paid_at,failure_code,expires_at")
    .eq("owner_id",auth.user.id);
  if (cursor) {
    historyQuery = historyQuery.or(
      "created_at.lt." + cursor.createdAt +
      ",and(created_at.eq." + cursor.createdAt + ",id.lt." + cursor.id + ")",
    );
  }
  const {data,error}=await historyQuery
    .order("created_at",{ascending:false})
    .order("id",{ascending:false})
    .limit(requestedLimit + 1);
  if(error){
    const reference=crypto.randomUUID();
    console.error("[billing.history] payment query failed",{reference,code:error.code??"UNKNOWN"});
    return NextResponse.json({error:"Payment history is temporarily unavailable.",reference},{status:503,headers:{"Cache-Control":"no-store"}});
  }
  const page = data ?? [];
  const hasMore = page.length > requestedLimit;
  const ordersPage = page.slice(0, requestedLimit);
  const lastOrder = ordersPage[ordersPage.length - 1];
  const nextCursor = hasMore && lastOrder
    ? Buffer.from(JSON.stringify({createdAt:lastOrder.created_at,id:lastOrder.id})).toString("base64url")
    : null;
  const orderIds=ordersPage.map((order)=>order.id);
  const attemptRowsPromise = (async (): Promise<{
    rows: Array<{ billing_order_id: string; provider_mode: string }>;
    error: unknown;
  }> => {
    if (!orderIds.length) return { rows: [], error: null };
    try {
      const service = createServiceClient();
      const result = await service.from("billing_payment_attempts")
        .select("billing_order_id,provider_mode")
        .in("billing_order_id", orderIds);
      if (result.error) return { rows: [], error: result.error };
      if (Array.isArray(result.data)) return { rows: result.data, error: null };
      return { rows: [], error: new Error("Payment mode history returned an invalid response.") };
    } catch {
      return { rows: [], error: new Error("Payment mode history is unavailable.") };
    }
  })();
  const modesByOrder=new Map<string,Set<string>>();
  for(const attempt of attemptRows){
    if(typeof attempt.billing_order_id!=="string")continue;
    const modes=modesByOrder.get(attempt.billing_order_id)??new Set<string>();
    modes.add(attempt.provider_mode==="test"||attempt.provider_mode==="live"?attempt.provider_mode:"unknown");
    modesByOrder.set(attempt.billing_order_id,modes);
  }
  const paymentIds=ordersPage.map((order)=>order.razorpay_payment_id).filter((id):id is string=>typeof id==="string");
  // These reads are independent and owner-scoped. Run them together so the
  // billing history waits for one network round trip instead of two.
  const [attemptResult, entitlementResult, refundResult] = await Promise.all([
    attemptRowsPromise,
    paymentIds.length
      ? supabase.from("site_publish_entitlements")
        .select("payment_reference,starts_at,expires_at")
        .eq("owner_id",auth.user.id)
        .in("payment_reference",paymentIds)
      : Promise.resolve({ data: [], error: null }),
    orderIds.length
      ? supabase.from("billing_refund_requests")
        .select("id,billing_order_id,status,amount_inr,refund_reference,created_at,reviewed_at,completed_at")
        .eq("owner_id",auth.user.id)
        .in("billing_order_id",orderIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const attemptRows = attemptResult.rows;
  const attemptRowsError = attemptResult.error;
  const entitlementRows = entitlementResult.data;
  const entitlementRowsError = entitlementResult.error;
  const entitlementByPayment=new Map((entitlementRows??[]).map((entitlement)=>[entitlement.payment_reference,entitlement]));
  const refundRows = refundResult.data;
  const refundStatusError = refundResult.error;
  const refundsByOrder=new Map((refundRows??[]).map((refund)=>[refund.billing_order_id,refund]));
  const now=Date.now();
  const orders=ordersPage.map((order)=>{
    const paidAt=typeof order.paid_at==="string"?Date.parse(order.paid_at):Number.NaN;
    const refundDeadline=paidAt+3*24*60*60*1000;
    const refundWindowEligible=order.status==="paid"&&Number.isFinite(paidAt)&&now<=refundDeadline;
    return {
      ...order,
      access_period_available:!entitlementRowsError,
      access_starts_at:entitlementRows?entitlementByPayment.get(order.razorpay_payment_id??"")?.starts_at??null:null,
      access_expires_at:entitlementRows?entitlementByPayment.get(order.razorpay_payment_id??"")?.expires_at??null:null,
      payment_mode_available:!attemptRowsError,
      payment_mode:attemptRowsError?"unknown":(() => {
        const modes=modesByOrder.get(order.id);
        if(!modes||!modes.size||modes.has("unknown"))return "unknown";
        return modes.size>1?"mixed":modes.has("live")?"live":"test";
      })(),
      refund_deadline_at:Number.isFinite(refundDeadline)?new Date(refundDeadline).toISOString():null,
      refund_window_eligible:refundWindowEligible,
      refund_window_reason:order.status!=="paid"
        ?"A completed payment is required."
        :!Number.isFinite(paidAt)
          ?"The payment confirmation date is unavailable."
          :refundWindowEligible
            ?"Refund requests may be submitted within three days of successful payment."
            :"The three-day refund request window has expired.",
      refund_status_available:!refundStatusError,
      refund_request:refundRows?refundsByOrder.get(order.id)??null:null,
    };
  });
  return NextResponse.json({orders,nextCursor},{headers:{"Cache-Control":"private,no-store"}});
}

