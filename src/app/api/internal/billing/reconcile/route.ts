import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { fetchRazorpayOrder, fetchRazorpayOrderPayments, isRazorpayKeyId, type RazorpayMode } from "@/server/billing/razorpay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const MAX_ATTEMPTS_PER_RUN = 50;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (typeof secret !== "string" || secret.length < 32 || secret.trim() !== secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(authorization);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const configuredMode = process.env.RAZORPAY_MODE ?? "test";
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if ((configuredMode !== "test" && configuredMode !== "live") ||
      !isRazorpayKeyId(keyId, configuredMode) ||
      typeof keySecret !== "string" || keySecret.length === 0 || keySecret.trim() !== keySecret) {
    return NextResponse.json({ error: "Payment reconciliation credentials are unavailable." }, { status: 503 });
  }

  try {
    const service = createServiceClient();
    const activeCutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const historicalCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [activeResult, historicalResult] = await Promise.all([
      service.from("billing_payment_attempts")
        .select("id,billing_order_id,razorpay_order_id,amount_inr,currency,provider_status,provider_mode,created_at")
        .in("provider_status", ["unknown", "created", "attempted"])
        .or(`last_reconciled_at.is.null,last_reconciled_at.lt.${activeCutoff}`)
        .order("last_reconciled_at", { ascending: true, nullsFirst: true })
        .order("created_at", { ascending: true })
        .limit(40),
      service.from("billing_payment_attempts")
        .select("id,billing_order_id,razorpay_order_id,amount_inr,currency,provider_status,provider_mode,created_at")
        .in("provider_status", ["failed", "expired", "paid", "duplicate_capture"])
        .or(`last_reconciled_at.is.null,last_reconciled_at.lt.${historicalCutoff}`)
        .order("last_reconciled_at", { ascending: true, nullsFirst: true })
        .order("created_at", { ascending: true })
        .limit(MAX_ATTEMPTS_PER_RUN - 40),
    ]);
    if (activeResult.error) throw activeResult.error;
    if (historicalResult.error) throw historicalResult.error;
    // The status partitions should be disjoint, but deduplicate defensively so
    // overlapping or inconsistent query results cannot fulfil one attempt twice.
    const attempts = [...new Map(
      [...(activeResult.data ?? []), ...(historicalResult.data ?? [])]
        .map((attempt) => [attempt.id, attempt] as const),
    ).values()];

    const oldestUnresolvedCreatedAt = activeResult.data?.reduce<string | null>((oldest, item) =>
      !oldest || Date.parse(item.created_at) < Date.parse(oldest) ? item.created_at : oldest, null) ?? null;
    const oldestUnresolvedAgeSeconds = oldestUnresolvedCreatedAt
      ? Math.max(0, Math.floor((Date.now() - Date.parse(oldestUnresolvedCreatedAt)) / 1000))
      : null;
    const summary = { scanned: attempts.length, reconciled: 0, duplicateCaptures: 0, manualReviewRequired: 0, unchanged: 0, deferred: 0, oldestUnresolvedAgeSeconds };
    const markAttemptChecked = async (attemptId: string) => {
      const { error } = await service
        .from("billing_payment_attempts")
        .update({ last_reconciled_at: new Date().toISOString() })
        .eq("id", attemptId);
      if (error) throw error;
    };
    for (const attempt of attempts ?? []) {
      try {
      if (typeof attempt.razorpay_order_id !== "string" ||
          !/^order_[A-Za-z0-9]{8,40}$/.test(attempt.razorpay_order_id) ||
          !Number.isSafeInteger(attempt.amount_inr) || attempt.currency !== "INR" || attempt.provider_mode !== configuredMode) {
        summary.manualReviewRequired += 1;
        await markAttemptChecked(attempt.id);
        continue;
      }

      const { data: billingOrder, error: billingOrderError } = await service
        .from("billing_orders")
        .select("id,status,amount_due_inr,currency")
        .eq("id", attempt.billing_order_id)
        .maybeSingle();
      if (billingOrderError) throw billingOrderError;
      if (!billingOrder || billingOrder.amount_due_inr !== attempt.amount_inr || billingOrder.currency !== "INR") {
        summary.manualReviewRequired += 1;
        await markAttemptChecked(attempt.id);
        continue;
      }

      const credentials = { keyId: keyId as string, keySecret, mode: configuredMode as RazorpayMode };
      const [providerOrder, payments] = await Promise.all([
        fetchRazorpayOrder({ credentials, orderId: attempt.razorpay_order_id }),
        fetchRazorpayOrderPayments({ credentials, orderId: attempt.razorpay_order_id }),
      ]);
      if (providerOrder.id !== attempt.razorpay_order_id ||
          providerOrder.amount !== attempt.amount_inr * 100 || providerOrder.currency !== "INR") {
        summary.manualReviewRequired += 1;
        await markAttemptChecked(attempt.id);
        continue;
      }
      const captured = payments.filter((payment) =>
        payment.order_id === attempt.razorpay_order_id && payment.status === "captured"
      );
      if (captured.length === 0 || providerOrder.status !== "paid") {
        if (providerOrder.status === "paid" || captured.length > 0) {
          summary.manualReviewRequired += 1;
        } else {
          summary.unchanged += 1;
        }
        await markAttemptChecked(attempt.id);
        continue;
      }

      for (const payment of captured) {
        if (payment.amount !== attempt.amount_inr * 100 || payment.currency !== "INR") {
          summary.manualReviewRequired += 1;
          continue;
        }
        const { data, error } = await service.rpc("complete_billing_order", {
          p_razorpay_order_id: attempt.razorpay_order_id,
          p_razorpay_payment_id: payment.id,
          p_amount_paise: payment.amount,
          p_currency: payment.currency,
        });
        const completion = Array.isArray(data) ? data[0] as Record<string, unknown> | undefined : undefined;
        if (error || !completion ||
            !["fulfilled", "already_fulfilled", "duplicate_capture", "refund_review_required"].includes(String(completion.disposition))) {
          throw error ?? new Error("Captured payment completion returned no recognised disposition.");
        }
        if (completion.disposition === "duplicate_capture" || completion.disposition === "refund_review_required") {
          summary.duplicateCaptures += 1;
          summary.manualReviewRequired += 1;
        } else {
          summary.reconciled += 1;
        }
      }
      await markAttemptChecked(attempt.id);
      } catch {
        // One provider/API/RPC failure must not block unrelated payment attempts.
        // Defer this attempt for the normal retry interval and continue the batch.
        summary.deferred += 1;
        await markAttemptChecked(attempt.id);
      }
    }

    return NextResponse.json(summary, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Payment reconciliation is incomplete and will be retried." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
