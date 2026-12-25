import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";

export const dynamic = "force-dynamic";

export async function GET() {
  const authClient = await createClient();
  const { data: auth, error: authError } = await authClient.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!isOwnerUserId(auth.user.id)) {
    return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  }
  if (!(await hasOwnerStepUp(authClient))) {
    return NextResponse.json({ error: "Complete MFA verification before viewing payment incidents." }, { status: 403 });
  }

  try {
    const service = createServiceClient();
    const { data: captures, error: capturesError } = await service
      .from("billing_payment_captures")
      .select("payment_id,attempt_id,billing_order_id,amount_paise,currency,disposition,created_at")
      .in("disposition", ["duplicate_capture", "refund_review_required"])
      .order("created_at", { ascending: false })
      .limit(100);
    if (capturesError) {
      return NextResponse.json({ error: "Payment incidents are temporarily unavailable." }, { status: 503 });
    }

    const rows = captures ?? [];
    const orderIds = [...new Set(rows.map((row) => row.billing_order_id))];
    const attemptIds = [...new Set(rows.map((row) => row.attempt_id))];
    const [ordersResult, attemptsResult] = await Promise.all([
      orderIds.length
        ? service.from("billing_orders").select("id,owner_id,site_id,status,amount_due_inr,currency").in("id", orderIds)
        : Promise.resolve({ data: [], error: null }),
      attemptIds.length
        ? service.from("billing_payment_attempts").select("id,razorpay_order_id,provider_mode,provider_status").in("id", attemptIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (ordersResult.error || attemptsResult.error) {
      return NextResponse.json({ error: "Payment incident context is temporarily unavailable." }, { status: 503 });
    }

    const orders = new Map((ordersResult.data ?? []).map((order) => [order.id, order]));
    const attempts = new Map((attemptsResult.data ?? []).map((attempt) => [attempt.id, attempt]));
    const incidents = rows.map((capture) => ({
      ...capture,
      order: orders.get(capture.billing_order_id) ?? null,
      attempt: attempts.get(capture.attempt_id) ?? null,
    }));
    return NextResponse.json({ incidents }, {
      headers: { "Cache-Control": "private,no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Payment incident monitoring is not configured." }, { status: 503 });
  }
}
