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
    .select("id,site_id,site_name_snapshot,template_id,duration_days,base_price_inr,discount_percent,amount_due_inr,currency,status,razorpay_payment_id,created_at,paid_at,failure_code,expires_at")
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
  return NextResponse.json({orders,nextCursor},{headers:{"Cache-Control":"private,no-store"}});
}

