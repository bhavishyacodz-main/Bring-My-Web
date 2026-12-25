import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";

export const dynamic = "force-dynamic";
const COOKIE = "bmw_site_deletion_reauth";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9]{3}-[89ab][0-9]{3}-[0-9a-f]{12}$/i;

type Attempt = { action: "request" | "cancel"; siteId: string; ownerId: string; startedAt: number };

function readAttempt(value: string | undefined): Attempt | null {
  if (!value || value.length > 1024) return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if ((parsed.action !== "request" && parsed.action !== "cancel") ||
        typeof parsed.siteId !== "string" || !UUID.test(parsed.siteId) ||
        typeof parsed.ownerId !== "string" || !UUID.test(parsed.ownerId) ||
        typeof parsed.startedAt !== "number" || !Number.isSafeInteger(parsed.startedAt)) return null;
    return parsed as Attempt;
  } catch { return null; }
}

function redirectWithResult(origin: string, result: "requested" | "restored" | "failed") {
  const url = new URL("/dashboard", origin);
  url.searchParams.set("deletion-recovery", result);
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function clearCookie(response: NextResponse) {
  response.cookies.set(COOKIE, "", {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: "/auth/deletion-reauth/callback", maxAge: 0,
  });
  return response;
}

function loginRedirect(origin: string) {
  const url = new URL("/login?error=deletion_reauth_account_mismatch", origin);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const origin = getAppOrigin();
  const attempt = readAttempt(request.cookies.get(COOKIE)?.value);
  if (!attempt) return clearCookie(redirectWithResult(origin, "failed"));

  const code = request.nextUrl.searchParams.get("code");
  const providerError = request.nextUrl.searchParams.get("error");
  if (providerError || !code) return clearCookie(redirectWithResult(origin, "failed"));

  try {
    const supabase = await createClient();
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) return clearCookie(redirectWithResult(origin, "failed"));

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const claims = claimsData?.claims as Record<string, unknown> | undefined;
    const authTime = Number(claims?.auth_time);
    const now = Math.floor(Date.now() / 1000);
    const hasGoogle = Boolean(user && (
      user.app_metadata?.provider === "google" ||
      (user.identities ?? []).some(identity => identity.provider === "google")
    ));
    const attemptIsFresh = attempt.startedAt <= now + 5 && now - attempt.startedAt <= 300;
    const freshGoogleAuthentication = !claimsError && Number.isSafeInteger(authTime) &&
      authTime <= now + 30 && authTime >= attempt.startedAt - 5 && now - authTime <= 900;

    if (userError || !user || user.id !== attempt.ownerId || !hasGoogle ||
        !attemptIsFresh || !freshGoogleAuthentication) {
      await supabase.auth.signOut({ scope: "local" });
      return clearCookie(loginRedirect(origin));
    }

    if (attempt.action === "request") {
      const { data, error } = await supabase.rpc("request_site_deletion", { p_site_id: attempt.siteId });
      const row = Array.isArray(data) ? data[0] : null;
      const confirmed = !error && row && typeof row.site_id === "string" &&
        row.site_id.toLowerCase() === attempt.siteId.toLowerCase() && row.status === "pending" &&
        typeof row.requested_at === "string" && Number.isFinite(Date.parse(row.requested_at)) &&
        typeof row.grace_until === "string" && Number.isFinite(Date.parse(row.grace_until));
      return clearCookie(redirectWithResult(origin, confirmed ? "requested" : "failed"));
    }

    const { data, error } = await supabase.rpc("cancel_site_deletion", { p_site_id: attempt.siteId });
    return clearCookie(redirectWithResult(origin, !error && data === true ? "restored" : "failed"));
  } catch {
    return clearCookie(redirectWithResult(origin, "failed"));
  }
}
