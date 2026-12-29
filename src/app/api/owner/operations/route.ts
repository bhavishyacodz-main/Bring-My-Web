import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import { isRazorpayKeyId } from "@/server/billing/razorpay";
import { reconcilePayments } from "@/server/billing/reconcile";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

export async function POST(request: Request) {
  if (!isSameOriginRequest(request))
    return json({ error: "Reload from the owner dashboard." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return json({ error: "Expected JSON." }, 415);
  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (
      error ||
      !data.user ||
      !isOwnerUserId(data.user.id) ||
      !(await hasOwnerStepUp(client))
    ) {
      return json({ error: "Sign in and verify owner access again." }, 403);
    }
    const raw = await readBoundedRequestText(request, 2048);
    if (!raw.ok) return json({ error: "Unable to read request." }, raw.status);
    let input;
    try {
      input = JSON.parse(raw.text);
    } catch {
      return json({ error: "Invalid JSON." }, 400);
    }
    const mode = process.env.RAZORPAY_MODE ?? "test";
    const secret = process.env.RAZORPAY_KEY_SECRET;
    const keys =
      (mode === "test" || mode === "live") &&
      isRazorpayKeyId(process.env.RAZORPAY_KEY_ID, mode) &&
      !!secret &&
      secret.trim() === secret;
    if (input?.action === "reconcile") {
      if (!keys || mode !== "live" || input.confirm !== "check-live-orders")
        return json(
          { error: "Live reconciliation is unavailable or unconfirmed." },
          409,
        );
      return await reconcilePayments();
    }
    const { search, filter, page } = input ?? {};
    if (
      input?.action !== "overview" ||
      typeof search !== "string" ||
      search.length > 254 ||
      !["all", "attention", "expiring", "paid", "inactive", "trial"].includes(
        filter,
      ) ||
      !Number.isInteger(page) ||
      page < 0 ||
      page > 100000
    )
      return json({ error: "Invalid search." }, 400);
    const result = await createServiceClient().rpc("owner_operations", {
      p_search: search.trim(),
      p_filter: filter,
      p_page: page,
    });
    if (result.error || !Array.isArray(result.data?.rows)) throw new Error();
    const cron = process.env.CRON_SECRET;
    return json({
      ...result.data,
      config: {
        mode: mode === "test" || mode === "live" ? mode : "invalid",
        keys,
        webhook: !!process.env.RAZORPAY_WEBHOOK_SECRET?.trim(),
        cron: !!cron && cron.trim() === cron && cron.length >= 32,
      },
    });
  } catch {
    return json(
      {
        error:
          "Owner data unavailable. Check the server configuration and database migration, then retry.",
      },
      503,
    );
  }
}
