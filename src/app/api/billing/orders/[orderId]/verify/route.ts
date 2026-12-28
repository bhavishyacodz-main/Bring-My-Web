import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { fetchRazorpayOrder, fetchRazorpayOrderPayments, isRazorpayKeyId } from "@/server/billing/razorpay";
import type { RazorpayMode } from "@/server/billing/razorpay";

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
  if (orderError) {
    console.error("[billing.verify] billing order lookup failed", { stage: "billing_order_lookup", errorCode: orderError.code ?? "UNKNOWN" });
    return NextResponse.json({ error: "Payment status is temporarily unavailable. Do not pay again while status is unknown." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (!order) return NextResponse.json({ error: "This billing order is unavailable." }, { status: 404 });
  if (order.status === "paid") {
    const service = createServiceClient();
    const { data: publicationRows, error: publicationError } = await service.rpc("publish_paid_site_snapshot", { p_site_id: order.site_id });
    const publication = Array.isArray(publicationRows) ? publicationRows[0] as Record<string, unknown> | undefined : undefined;
    if (publicationError || !publication) {
      console.error("[billing.verify] paid-site publication recovery failed", { stage: "paid_order_recovery", errorName: publicationError?.code ?? "MissingPublicationResult" });
    }
    return NextResponse.json({
      status: "paid", orderId: order.id, siteId: order.site_id, amountInr: order.amount_due_inr,
      currency: order.currency, paymentId: order.razorpay_payment_id, paidAt: order.paid_at,
      publicationStatus: publicationError || !publication ? "pending" : publication.disposition,
      publicationVersion: typeof publication?.publication_version === "number" ? publication.publication_version : null,
    }, { headers: { "Cache-Control": "no-store" } });
  }
  if (order.status === "refunded") {
    return NextResponse.json({
      status: "refunded",
      orderId: order.id,
      error: "The provider confirms this payment was refunded. Publishing access was not granted; contact support if you need help with the refund.",
    }, { headers: { "Cache-Control": "no-store" } });
  }
  if (order.razorpay_order_id !== null && (typeof order.razorpay_order_id !== "string" || !/^order_[A-Za-z0-9]{8,40}$/.test(order.razorpay_order_id))) {
    return NextResponse.json({ status: order.status === "failed" || order.status === "cancelled" ? "failed" : "order_prepared", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
  }

  const modeValue = process.env.RAZORPAY_MODE ?? "test";
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const keyIdPresent = typeof keyId === "string" && keyId.length > 0;
  if ((modeValue !== "test" && modeValue !== "live") || typeof keySecret !== "string" || !keySecret || keySecret.trim() !== keySecret) {
    console.error("[billing.verify] Razorpay verification configuration is incomplete", {
      stage: "credential_configuration",
      modeValid: modeValue === "test" || modeValue === "live",
      keySecretPresent: typeof keySecret === "string" && keySecret.length > 0,
      keySecretWhitespaceValid: typeof keySecret === "string" && keySecret.trim() === keySecret,
    });
    return NextResponse.json({ error: "Payment verification is not configured for this environment. Do not pay again while status is unknown." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const mode: RazorpayMode = modeValue;
  if (!isRazorpayKeyId(keyId, mode)) {
    console.error("[billing.verify] Razorpay key ID does not match the configured mode", {
      stage: "credential_configuration",
      mode,
      keyIdPresent,
    });
    return NextResponse.json({ error: "Payment verification is not configured for this environment. Do not pay again while status is unknown." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const service = createServiceClient();
  let verificationStage = "payment_attempt_history";
  try {
    const { data: attempts, error: attemptsError } = await service.from("billing_payment_attempts")
      .select("razorpay_order_id,amount_inr,currency,provider_mode")
      .eq("billing_order_id", order.id);
    if (attemptsError || !Array.isArray(attempts)) {
      return NextResponse.json({ error: "Payment attempt history is temporarily unavailable. Do not pay again while status is unknown." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    if (typeof order.razorpay_order_id === "string" && !attempts.some((attempt) => attempt.razorpay_order_id === order.razorpay_order_id)) {
      return NextResponse.json({ error: "The active provider reference is missing from payment history. Do not pay again; manual reconciliation is required." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    const credentials = { keyId, keySecret, mode };
    for (const attempt of attempts) {
      if (typeof attempt.razorpay_order_id !== "string" || !/^order_[A-Za-z0-9]{8,40}$/.test(attempt.razorpay_order_id) ||
        attempt.amount_inr !== order.amount_due_inr || attempt.currency !== "INR" || attempt.provider_mode !== mode) {
        return NextResponse.json({ error: "A previous payment reference or its recorded Razorpay mode does not match this purchase. Do not pay again; manual reconciliation with the original mode is required." }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
    }
    if (attempts.length === 0) {
      return NextResponse.json({ status: order.status === "failed" || order.status === "cancelled" ? "failed" : "order_prepared", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
    }

    verificationStage = "razorpay_provider_reconciliation";
    const providerHistory = new Map<string,{
      order:Awaited<ReturnType<typeof fetchRazorpayOrder>>;
      payments:Awaited<ReturnType<typeof fetchRazorpayOrderPayments>>;
    }>();
    for(let offset=0;offset<attempts.length;offset+=4){
      const batch=await Promise.all(attempts.slice(offset,offset+4).map(async attempt=>{
        const orderId=attempt.razorpay_order_id as string;
        const [providerOrder,payments]=await Promise.all([
          fetchRazorpayOrder({credentials,orderId}),
          fetchRazorpayOrderPayments({credentials,orderId}),
        ]);
        return {orderId,providerOrder,payments};
      }));
      for(const item of batch)providerHistory.set(item.orderId,{order:item.providerOrder,payments:item.payments});
    }

    let activeProviderOrder: Awaited<ReturnType<typeof fetchRazorpayOrder>> | null = null;
    let activePayments: Awaited<ReturnType<typeof fetchRazorpayOrderPayments>> = [];
    let fulfilledPaymentId: string | null = null;
    let duplicateCaptureDetected = false;
    let unresolvedHistory = false;

    for (const attempt of attempts) {
      const history=providerHistory.get(attempt.razorpay_order_id as string);
      if(!history)return NextResponse.json({error:"A previous payment attempt could not be checked. Do not pay again."},{status:503,headers:{"Cache-Control":"no-store"}});
      const providerOrder=history.order;
      const payments=history.payments;
      if (providerOrder.id !== attempt.razorpay_order_id || providerOrder.amount !== order.amount_due_inr * 100 || providerOrder.currency !== "INR") {
        return NextResponse.json({ error: "A provider order does not match this billing order. Payment needs manual reconciliation." }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      if (attempt.razorpay_order_id === order.razorpay_order_id) {
        activeProviderOrder = providerOrder;
        activePayments = payments.filter((payment) => payment.order_id === attempt.razorpay_order_id);
      }

      const captured = payments.filter((payment) => payment.order_id === attempt.razorpay_order_id && payment.status === "captured");
      if (captured.length > 0) {
        if (providerOrder.status !== "paid" || captured.some((payment) => payment.amount !== order.amount_due_inr * 100 || payment.currency !== "INR")) {
          return NextResponse.json({ error: "A captured payment is being reconciled. Do not pay again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
        }
        for (const payment of captured) {
          verificationStage = "billing_order_fulfilment";
          const { data: completionRows, error: fulfilError } = await service.rpc("complete_billing_order", {
            p_razorpay_order_id: attempt.razorpay_order_id,
            p_razorpay_payment_id: payment.id,
            p_amount_paise: payment.amount,
            p_currency: payment.currency,
          });
          const completion = Array.isArray(completionRows) ? completionRows[0] as Record<string, unknown> | undefined : undefined;
          if (fulfilError || !completion || !["fulfilled", "already_fulfilled", "duplicate_capture", "refund_review_required"].includes(String(completion.disposition))) {
            return NextResponse.json({ error: "Your captured payment is safe and is still being reconciled. Do not pay again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
          }
          if (completion.disposition === "duplicate_capture" || completion.disposition === "refund_review_required") {
            duplicateCaptureDetected = true;
            continue;
          }
          fulfilledPaymentId = payment.id;
        }
      } else if (attempt.razorpay_order_id !== order.razorpay_order_id && providerOrder.status !== "paid") {
        // Never invite a retry while a previous reference might still settle.
        const finalFailure = providerOrder.status === "attempted" && providerOrder.attempts > 0 &&
          payments.length === providerOrder.attempts && payments.every((payment) =>
            payment.order_id === providerOrder.id && payment.status === "failed" &&
            payment.amount === providerOrder.amount && payment.currency === "INR");
        if (!finalFailure) unresolvedHistory = true;
      } else if (providerOrder.status === "paid") {
        return NextResponse.json({ error: "The payment provider reports this order as paid, but capture details are not yet available. Do not pay again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
    }

    if (duplicateCaptureDetected && fulfilledPaymentId) {
      // The original captured payment has already fulfilled the purchase. Keep
      // publication recovery independent from the extra-capture review outcome.
      const { data: publicationRows, error: publicationError } = await service.rpc("publish_paid_site_snapshot", { p_site_id: order.site_id });
      const publication = Array.isArray(publicationRows) ? publicationRows[0] as Record<string, unknown> | undefined : undefined;
      const publicationConfirmed = !publicationError && publication &&
        ["published", "already_published"].includes(String(publication.disposition));
      return NextResponse.json({
        status: "paid", orderId: order.id, siteId: order.site_id, amountInr: order.amount_due_inr,
        currency: "INR", paymentId: fulfilledPaymentId,
        publicationStatus: publicationConfirmed ? publication.disposition : "pending",
        publicationVersion: typeof publication?.publication_version === "number" ? publication.publication_version : null,
        manualReviewRequired: true,
        duplicateCaptureDetected: true,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (duplicateCaptureDetected) {
      return NextResponse.json({ status: "manual_review", orderId: order.id, disposition: "duplicate_capture", message: "An additional captured payment needs reconciliation. The original purchase is protected. Do not pay again." }, { status: 409, headers: { "Cache-Control": "no-store" } });
    }
    if (fulfilledPaymentId) {
      const { data: publicationRows, error: publicationError } = await service.rpc("publish_paid_site_snapshot", { p_site_id: order.site_id });
      const publication = Array.isArray(publicationRows) ? publicationRows[0] as Record<string, unknown> | undefined : undefined;
      if (publicationError || !publication) {
        console.error("[billing.verify] paid-site publication recovery failed", { stage: "captured_payment_recovery", errorName: publicationError?.code ?? "MissingPublicationResult" });
      }
      return NextResponse.json({
        status: "paid", orderId: order.id, siteId: order.site_id, amountInr: order.amount_due_inr,
        currency: "INR", paymentId: fulfilledPaymentId,
        publicationStatus: publicationError || !publication ? "pending" : publication.disposition,
        publicationVersion: typeof publication?.publication_version === "number" ? publication.publication_version : null,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (unresolvedHistory && activeProviderOrder) {
      return NextResponse.json({ status: "awaiting_confirmation", orderId: order.id }, { status: 202, headers: { "Cache-Control": "no-store" } });
    }
    if (order.razorpay_order_id === null || !activeProviderOrder) {
      return NextResponse.json({ status: order.status === "failed" || order.status === "cancelled" ? "failed" : "order_prepared", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
    }

    const localCheckoutExpired = typeof order.expires_at === "string" && Number.isFinite(Date.parse(order.expires_at)) && Date.parse(order.expires_at) <= Date.now();
    const allAttemptsFailed = activeProviderOrder.attempts > 0 && activePayments.length === activeProviderOrder.attempts &&
      activePayments.every((payment) => payment.status === "failed" && payment.amount === order.amount_due_inr * 100 && payment.currency === "INR");
    if (!["created","attempted","paid"].includes(activeProviderOrder.status)) {
      return NextResponse.json({status:"manual_review",orderId:order.id,message:"The provider returned an unknown order state. Do not pay again; support reconciliation is required."},{status:409,headers:{"Cache-Control":"no-store"}});
    }
    const noProviderPaymentAttempts = activeProviderOrder.status === "created" &&
      activeProviderOrder.attempts === 0 && activePayments.length === 0;
    const attemptedOrderFinalFailed = activeProviderOrder.status === "attempted" && allAttemptsFailed;
    if (attemptedOrderFinalFailed) return NextResponse.json({ status: "retryable", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
    if (noProviderPaymentAttempts && !localCheckoutExpired) {
      // Closing the modal before attempting payment leaves the same order usable.
      return NextResponse.json({ status: "not_started", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
    }
    if (localCheckoutExpired && noProviderPaymentAttempts) {
      return NextResponse.json({ status: "retryable", orderId: order.id }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ status: "awaiting_confirmation", orderId: order.id }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    const providerError = cause instanceof Error && cause.name === "RazorpayApiError"
      ? cause as Error & { status?: unknown; providerCode?: unknown; providerField?: unknown; providerReason?: unknown; providerSource?: unknown; providerStep?: unknown }
      : null;
    const safeToken = (value: unknown) =>
      typeof value === "string" && /^[A-Z0-9_]{1,80}$/i.test(value) ? value : "UNKNOWN";
    console.error("[billing.verify] payment reconciliation failed", {
      stage: verificationStage,
      errorName: cause instanceof Error ? cause.name : "UnknownError",
      ...(providerError ? {
        providerStatus: typeof providerError.status === "number" && Number.isInteger(providerError.status) ? providerError.status : "UNKNOWN",
        providerCode: safeToken(providerError.providerCode),
        providerField: safeToken(providerError.providerField),
        providerReason: safeToken(providerError.providerReason),
        providerSource: safeToken(providerError.providerSource),
        providerStep: safeToken(providerError.providerStep),
      } : {}),
    });
    return NextResponse.json({ error: "Payment status could not be confirmed with Razorpay. Do not pay again; check again shortly." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
