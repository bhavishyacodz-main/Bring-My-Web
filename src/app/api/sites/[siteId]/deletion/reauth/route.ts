import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import { getAppOrigin } from "@/server/auth/app-url";

export const dynamic = "force-dynamic";
const COOKIE = "bmw_site_deletion_reauth";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403, headers });
  const { siteId } = await context.params;
  if (!UUID.test(siteId)) return NextResponse.json({ error: "The website identifier is invalid." }, { status: 400, headers });

  if (!/^application\\/json(?:\\s*;|$)/i.test(request.headers.get("content-type")?.trim() ?? "")) {
    return NextResponse.json({ error: "A JSON request is required." }, { status: 415, headers });
  }
  const bounded = await readBoundedRequestText(request, 1024);
  if (!bounded.ok) return NextResponse.json({ error: "A small, valid JSON recovery action is required." }, { status: bounded.status === 413 ? 413 : 400, headers });
  let body: unknown;
  try { body = JSON.parse(bounded.text); } catch { return NextResponse.json({ error: "A valid recovery action is required." }, { status: 400, headers }); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => key !== "action") ||
      !["request", "cancel"].includes(String((body as { action?: unknown }).action))) {
    return NextResponse.json({ error: "A valid recovery action is required." }, { status: 400, headers });
  }
  const action = (body as { action: "request" | "cancel" }).action;
  let supabase: Awaited<ReturnType<typeof createClient>>;
  let user: NonNullable<Awaited<ReturnType<typeof createClient>> extends Promise<infer T> ? Awaited<ReturnType<typeof T.auth.getUser>>["data"]["user"] : never>;
  try {
    supabase = await createClient();
    const auth = await supabase.auth.getUser();
    if (auth.error || !auth.data.user) return NextResponse.json({ error: "Please sign in again to continue." }, { status: 401, headers });
    user = auth.data.user;
  } catch {
    return NextResponse.json({ error: "Authentication is temporarily unavailable. Please try again." }, { status: 503, headers });
  }
  const hasGoogle = user.app_metadata?.provider === "google" ||
    (user.identities ?? []).some(identity => identity.provider === "google");
  if (!hasGoogle) return NextResponse.json({ error: "Google verification is not linked to this account." }, { status: 409, headers });

  let origin: string;
  try { origin = getAppOrigin(); } catch {
    return NextResponse.json({ error: "Secure account verification is temporarily unavailable." }, { status: 503, headers });
  }

  const cookieStore = await cookies();
  const nonce = crypto.randomUUID();
  cookieStore.set(COOKIE, JSON.stringify({
    action, siteId: siteId.toLowerCase(), ownerId: user.id, startedAt: Math.floor(Date.now() / 1000), nonce,
  }), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: "/auth/callback", maxAge: 300,
  });

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: (() => { const callback = new URL("/auth/callback", origin); callback.searchParams.set("site-deletion-reauth", nonce); return callback.toString(); })(),
        queryParams: { prompt: "select_account", max_age: "0" },
      },
    });
    if (error || !data.url) throw new Error("Google OAuth could not be started.");
    return NextResponse.json({ url: data.url }, { headers });
  } catch {
    cookieStore.set(COOKIE, "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
      path: "/auth/callback", maxAge: 0,
    });
    return NextResponse.json({ error: "Google verification could not be started. Please try again." }, { status: 503, headers });
  }
}
