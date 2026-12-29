import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconcilePayments } from "@/server/billing/reconcile";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";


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

  return reconcilePayments();
}
