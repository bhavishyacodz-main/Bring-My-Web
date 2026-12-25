import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

const DELETION_REAUTH_COOKIE = "bmw_site_deletion_reauth";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9]{3}-[89ab][0-9]{3}-[0-9a-f]{12}$/i;
type DeletionReauthAttempt = { action: "request" | "cancel"; siteId: string; ownerId: string; startedAt: number; nonce: string };

function readDeletionReauthAttempt(value: string | undefined): DeletionReauthAttempt | null {
  if (!value || value.length > 1024) return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if ((parsed.action !== "request" && parsed.action !== "cancel") ||
        typeof parsed.siteId !== "string" || !UUID_PATTERN.test(parsed.siteId) ||
        typeof parsed.ownerId !== "string" || !UUID_PATTERN.test(parsed.ownerId) ||
        typeof parsed.startedAt !== "number" || !Number.isSafeInteger(parsed.startedAt) ||
        typeof parsed.nonce !== "string" || !UUID_PATTERN.test(parsed.nonce)) return null;
    return parsed as DeletionReauthAttempt;
  } catch { return null; }
}

function clearReauthCookie(response: NextResponse) {
  response.cookies.set(DELETION_REAUTH_COOKIE, "", {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: "/auth/callback", maxAge: 0,
  });
  return response;
}

function loginRedirect(origin: string, nextPath: string, error: string) {
  const url = new URL("/login", origin);
  url.searchParams.set("error", error);
  if (nextPath !== "/dashboard") url.searchParams.set("next", nextPath);
  return NextResponse.redirect(url);
}

function deletionRecoveryRedirect(origin: string, result: "requested" | "restored" | "failed") {
  const url = new URL("/dashboard", origin);
  url.searchParams.set("deletion-recovery", result);
  return NextResponse.redirect(url);
}

async function completeDeletionReauth(
  supabase: Awaited<ReturnType<typeof createClient>>,
  attempt: DeletionReauthAttempt,
  origin: string,
) {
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
    return loginRedirect(origin, "/dashboard", "deletion_reauth_account_mismatch");
  }

  if (attempt.action === "request") {
    const { data, error } = await supabase.rpc("request_site_deletion", { p_site_id: attempt.siteId });
    const row = Array.isArray(data) ? data[0] : null;
    const confirmed = !error && row && typeof row.site_id === "string" &&
      row.site_id.toLowerCase() === attempt.siteId.toLowerCase() && row.status === "pending" &&
      typeof row.requested_at === "string" && Number.isFinite(Date.parse(row.requested_at)) &&
      typeof row.grace_until === "string" && Number.isFinite(Date.parse(row.grace_until));
    return deletionRecoveryRedirect(origin, confirmed ? "requested" : "failed");
  }

  const { data, error } = await supabase.rpc("cancel_site_deletion", { p_site_id: attempt.siteId });
  return deletionRecoveryRedirect(origin, !error && data === true ? "restored" : "failed");
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const appOrigin = getAppOrigin();
  const nextPath = getSafeNextPath(params.get("next"), appOrigin);
  const returnTo = getSafeNextPath(params.get("returnTo"), appOrigin);
  const cookieValue = request.cookies.get(DELETION_REAUTH_COOKIE)?.value;
  const attempt = readDeletionReauthAttempt(cookieValue);
  const callbackNonce = params.get("site-deletion-reauth");
  const isDeletionReauth = Boolean(attempt && callbackNonce && callbackNonce === attempt.nonce);

  if (callbackNonce && !isDeletionReauth) {
    return clearReauthCookie(deletionRecoveryRedirect(appOrigin, "failed"));
  }

  if (isDeletionReauth) {
    const providerError = params.get("error");
    const code = params.get("code");
    if (providerError || !code) return clearReauthCookie(deletionRecoveryRedirect(appOrigin, "failed"));
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return clearReauthCookie(deletionRecoveryRedirect(appOrigin, "failed"));
      const response = await completeDeletionReauth(supabase, attempt as DeletionReauthAttempt, appOrigin);
      return clearReauthCookie(response);
    } catch {
      return clearReauthCookie(deletionRecoveryRedirect(appOrigin, "failed"));
    }
  }

  const finishNormal = (response: NextResponse) => cookieValue ? clearReauthCookie(response) : response;
  const providerError = params.get("error");
  if (providerError) {
    return finishNormal(providerError === "access_denied"
      ? loginRedirect(appOrigin, nextPath, "auth_callback_cancelled")
      : loginRedirect(appOrigin, nextPath, "auth_callback_unavailable"));
  }

  const code = params.get("code");
  if (!code) return finishNormal(loginRedirect(appOrigin, nextPath, "auth_callback_failed"));

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const temporary = error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500;
      return finishNormal(loginRedirect(appOrigin, nextPath, temporary ? "auth_callback_unavailable" : "auth_callback_failed"));
    }
    const { data: { user }, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !user) return finishNormal(loginRedirect(appOrigin, nextPath, "auth_callback_failed"));
  } catch {
    return finishNormal(loginRedirect(appOrigin, nextPath, "auth_callback_unavailable"));
  }

  const destination = nextPath === "/update-password" ? new URL("/update-password", appOrigin) : new URL(nextPath, appOrigin);
  if (nextPath === "/update-password" && returnTo !== "/dashboard") destination.searchParams.set("next", returnTo);
  return finishNormal(NextResponse.redirect(destination));
}
