import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { getAppOrigin } from "@/server/auth/app-url";

export const dynamic = "force-dynamic";
const COOKIE = "bmw_site_deletion_reauth";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403, headers });
  const { siteId } = await context.params;
  if (!UUID.test(siteId)) return NextResponse.json({ error: "The website identifier is invalid." }, { status: 400, headers });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "A valid recovery action is required." }, { status: 400, headers }); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => key !== "action") ||
      !["request", "cancel"].includes(String((body as { action?: unknown }).action))) {
    return NextResponse.json({ error: "A valid recovery action is required." }, { status: 400, headers });
  }
  const action = (body as { action: "request" | "cancel" }).action;
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Please sign in again to continue." }, { status: 401, headers });
  const hasGoogle = auth.user.app_metadata?.provider === "google" ||
    (auth.user.identities ?? []).some(identity => identity.provider === "google");
  if (!hasGoogle) return NextResponse.json({ error: "Google verification is not linked to this account." }, { status: 409, headers });

  let origin: string;
  try { origin = getAppOrigin(); } catch {
    return NextResponse.json({ error: "Secure account verification is temporarily unavailable." }, { status: 503, headers });
  }

  const cookieStore = await cookies();
  const nonce = crypto.randomUUID();
  cookieStore.set(COOKIE, JSON.stringify({
    action, siteId: siteId.toLowerCase(), ownerId: auth.user.id, startedAt: Math.floor(Date.now() / 1000), nonce,
  }), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: "/auth/callback", maxAge: 300,
  });

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: (() => { const callback = new URL("/auth/callback", origin); callback.searchParams.set("site-deletion-reauth", nonce); return callback.toString(); })(),
      queryParams: { prompt: "select_account", max_age: "0" },
    },
  });
  if (error || !data.url) {
    cookieStore.set(COOKIE, "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
      path: "/auth/callback", maxAge: 0,
    });
    return NextResponse.json({ error: "Google verification could not be started. Please try again." }, { status: 503, headers });
  }
  return NextResponse.json({ url: data.url }, { headers });
}
