import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic="force-dynamic";

export async function GET(request: Request){
  const supabase=await createClient();
  const {data:auth,error:authError}=await supabase.auth.getUser();
  if(authError||!auth.user)return NextResponse.json({error:"Authentication required."},{status:401});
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
    .select("id,site_id,template_id,duration_days,base_price_inr,discount_percent,amount_due_inr,currency,status,razorpay_payment_id,created_at,paid_at,failure_code")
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
  if(error)return NextResponse.json({error:"Payment history is temporarily unavailable."},{status:503});
  const page = data ?? [];
  const hasMore = page.length > requestedLimit;
  const ordersPage = page.slice(0, requestedLimit);
  const lastOrder = ordersPage[ordersPage.length - 1];
  const nextCursor = hasMore && lastOrder
    ? Buffer.from(JSON.stringify({createdAt:lastOrder.created_at,id:lastOrder.id})).toString("base64url")
    : null;
  const now = Date.now();
  const orders = ordersPage.map((order) => {
    const paidAt = typeof order.paid_at === "string" ? Date.parse(order.paid_at) : Number.NaN;
    const refundDeadline = paidAt + 3 * 24 * 60 * 60 * 1000;
    const refundWindowEligible = order.status === "paid" && Number.isFinite(paidAt) && now <= refundDeadline;
    return {
      ...order,
      refund_window_eligible: refundWindowEligible,
      refund_window_reason: order.status !== "paid"
        ? "A completed payment is required."
        : !Number.isFinite(paidAt)
          ? "The payment confirmation date is unavailable."
          : refundWindowEligible
            ? "Refund requests may be submitted within three days of successful payment."
            : "The three-day refund request window has expired.",
    };
  });
  const { data: trialRows, error: trialError } = await supabase
    .from("site_template_trial_redemptions")
    .select("id,site_id,template_id,activated_at,expires_at")
    .eq("owner_id", auth.user.id)
    .order("activated_at", { ascending: false });
  const trialHistoryAvailable = !trialError && Array.isArray(trialRows);
  const trialSiteIds = trialHistoryAvailable
    ? [...new Set(trialRows.map((trial) => trial.site_id).filter((id): id is string => typeof id === "string"))]
    : [];
  const { data: trialSites } = trialSiteIds.length
    ? await supabase.from("sites").select("id,name").eq("user_id", auth.user.id).in("id", trialSiteIds)
    : { data: [] };
  const siteNames = new Map((trialSites ?? []).map((site) => [site.id, site.name]));
  const entitlementChecks = await Promise.all(trialSiteIds.map(async (siteId) => {
    const { data: entitlement, error: entitlementError } = await supabase.rpc("get_my_site_publication_entitlement", { p_site_id: siteId });
    const value = Array.isArray(entitlement) ? entitlement[0] : entitlement;
    const contractAvailable = !entitlementError && Boolean(
      value && typeof value === "object" &&
      Object.prototype.hasOwnProperty.call(value, "entitlement_source"),
    );
    return [siteId, {
      available: contractAvailable,
      source: contractAvailable && value && typeof value.entitlement_source === "string"
        ? value.entitlement_source
        : null,
    }] as const;
  }));
  const activeSourceBySite = new Map(entitlementChecks);
  const trials = trialHistoryAvailable ? trialRows.map((trial) => ({
    id: trial.id,
    site_id: trial.site_id,
    site_name: siteNames.get(trial.site_id) ?? "Website (may have been deleted)",
    template_id: trial.template_id,
    amount_inr: 0,
    record_type: "trial" as const,
    activated_at: trial.activated_at,
    expires_at: trial.expires_at,
    status: Date.parse(trial.expires_at) > now ? "active" as const : "expired" as const,
    current_entitlement_status: activeSourceBySite.get(trial.site_id)?.available === false
      ? "Status unavailable — refresh Billing Centre"
      : activeSourceBySite.get(trial.site_id)?.source === "payment"
        ? "Paid plan active"
        : activeSourceBySite.get(trial.site_id)?.source === "trial"
          ? "Trial active"
          : activeSourceBySite.get(trial.site_id)?.source === "complimentary" || activeSourceBySite.get(trial.site_id)?.source === "complimentary_override"
            ? "Complimentary access active"
            : "No active publishing entitlement",
  })) : [];
  return NextResponse.json({orders,trials,trialHistoryAvailable,nextCursor},{headers:{"Cache-Control":"private,no-store"}});
}
