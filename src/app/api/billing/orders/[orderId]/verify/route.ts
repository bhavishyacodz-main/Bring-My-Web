import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { fetchRazorpayOrder, fetchRazorpayOrderPayments, isRazorpayKeyId } from "@/server/billing/razorpay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, context: { params: Promise<{ orderId: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { orderId } = await context.params;
  if (!UUID.test(orderId)) return NextResponse.json({ error: "The billing order is invalid." }, { status: 400 });

  const { data: order, error: orderError } = await supabase.from("billing_orders")
    .select("id,owner_id,site_id,status,amount_due_inr,currency,razorpay_order_id,razorpay_payment_id,paid_at,expires_at")
    .eq("id", orderId)
    .eq("owner_id", auth.user.id)
    .maybeSingle();
  if (orderError) return NextResponse.json({ error: "Payment status is temporarily unavailable. Do not pay again while status is unknown." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!order) return NextResponse.json({ error: "This billing order is unavailable." }, { status: 404 });
  if (order.status === "paid") {
    return NextResponse.json({ status: "paid", orderId: order.id, siteId: order.site_id, amountInr: order.amount_due_inr, currency: order.currency, paymentId: order.razorpay_payment_id, paidAt: order.paid_at }, { headers: { "Cache-Control": "no-store" } });
  }
  if (typeof order.razorpay_order_id !== "string" || !/^order_[A-Za-z0-9]{8,40}$/.test(order.razorpay_order_id)) {
    return NextResponse.json({ status: order.status === "failed" || order.status === "cancelled" ? "failed" : "order_prepared", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
  }

  const mode = process.env.RAZORPAY_MODE ?? "test";
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if ((mode !== "test" && mode !== "live") || !isRazorpayKeyId(keyId, mode) || typeof keySecret !== "string" || !keySecret || keySecret.trim() !== keySecret) {
    return NextResponse.json({ error: "Payment verification is not configured for this environment. Do not pay again while status is unknown." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const credentials = { keyId, keySecret, mode };
    const providerOrder = await fetchRazorpayOrder({ credentials, orderId: order.razorpay_order_id });
    if (providerOrder.id !== order.razorpay_order_id || providerOrder.amount !== order.amount_due_inr * 100 || providerOrder.currency !== "INR") {
      return NextResponse.json({ error: "The provider order does not match this billing order. Payment needs manual reconciliation." }, { status: 409, headers: { "Cache-Control": "no-store" } });
    }
    const payments = await fetchRazorpayOrderPayments({ credentials, orderId: order.razorpay_order_id });
    const matchingPayments = payments.filter((payment) => payment.order_id === order.razorpay_order_id);
    const captured = matchingPayments.filter((payment) => payment.status === "captured");
    if (captured.length > 1) {
      return NextResponse.json({ error: "More than one captured payment is associated with this checkout. Do not pay again; support reconciliation is required." }, { status: 409, headers: { "Cache-Control": "no-store" } });
    }
    if (captured.length === 1) {
      const payment = captured[0];
      if (providerOrder.status !== "paid" || payment.amount !== order.amount_due_inr * 100 || payment.currency !== "INR") {
        return NextResponse.json({ error: "The captured payment is being reconciled. Do not pay again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      const service = createServiceClient();
      const { data: fulfilled, error: fulfilError } = await service.rpc("complete_billing_order", {
        p_razorpay_order_id: order.razorpay_order_id,
        p_razorpay_payment_id: payment.id,
        p_amount_paise: payment.amount,
        p_currency: payment.currency,
      });
      if (fulfilError || !Array.isArray(fulfilled) || fulfilled.length === 0) {
        return NextResponse.json({ error: "Your captured payment is safe and is still being reconciled. Do not pay again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json({ status: "paid", orderId: order.id, siteId: order.site_id, amountInr: order.amount_due_inr, currency: "INR", paymentId: payment.id }, { headers: { "Cache-Control": "no-store" } });
    }

    const localCheckoutExpired = typeof order.expires_at === "string" && Number.isFinite(Date.parse(order.expires_at)) && Date.parse(order.expires_at) <= Date.now();
    const allAttemptsFailed = providerOrder.attempts > 0 && matchingPayments.length === providerOrder.attempts && matchingPayments.every((payment) => payment.status === "failed" && payment.amount === order.amount_due_inr * 100 && payment.currency === "INR");
    if (localCheckoutExpired && providerOrder.status === "expired") return NextResponse.json({ status: "expired", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
    if (localCheckoutExpired && allAttemptsFailed) return NextResponse.json({ status: "failed", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
    if (localCheckoutExpired && providerOrder.status === "created" && providerOrder.attempts === 0 && matchingPayments.length === 0) {
      return NextResponse.json({ status: "retryable", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ status: "awaiting_confirmation", orderId: order.id }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Payment status could not be confirmed with Razorpay. Do not pay again; check again shortly." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
