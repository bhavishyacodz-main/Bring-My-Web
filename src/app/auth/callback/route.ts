import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

const DELETION_REAUTH_COOKIE = "bmw_site_deletion_reauth";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9]{3}-[89ab][0-9]{3}-[0-9a-f]{12}$/i;
type DeletionReauthAttempt = { action: "request" | "cancel"; siteId: string; ownerId: string; startedAt: number };

function readDeletionReauthAttempt(value: string | undefined): DeletionReauthAttempt | null {
  if (!value || value.length > 1024) return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if ((parsed.action !== "request" && parsed.action !== "cancel") ||
        typeof parsed.siteId !== "string" || !UUID_PATTERN.test(parsed.siteId) ||
        typeof parsed.ownerId !== "string" || !UUID_PATTERN.test(parsed.ownerId) ||
        typeof parsed.startedAt !== "number" || !Number.isSafeInteger(parsed.startedAt)) return null;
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

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const appOrigin = getAppOrigin();
  const nextPath = getSafeNextPath(params.get("next"), appOrigin);
  const returnTo = getSafeNextPath(params.get("returnTo"), appOrigin);
  const reauthCookie = request.cookies.get(DELETION_REAUTH_COOKIE)?.value;
  const hasReauthAttempt = params.get("flow") === "site-deletion" && typeof reauthCookie === "string";
  const providerError = params.get("error");
  if (providerError) {
    const response = providerError === "access_denied"
      ? loginRedirect(appOrigin, nextPath, "auth_callback_cancelled")
      : loginRedirect(appOrigin, nextPath, "auth_callback_unavailable");
    return hasReauthAttempt ? clearReauthCookie(response) : response;
  }

  const code = params.get("code");
  if (!code) {
    const response = loginRedirect(appOrigin, nextPath, "auth_callback_failed");
    return hasReauthAttempt ? clearReauthCookie(response) : response;
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const temporary = error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500;
      const response = loginRedirect(appOrigin, nextPath, temporary ? "auth_callback_unavailable" : "auth_callback_failed");
      return hasReauthAttempt ? clearReauthCookie(response) : response;
    }

    const { data: { user }, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !user) {
      const response = loginRedirect(appOrigin, nextPath, "auth_callback_failed");
      return hasReauthAttempt ? clearReauthCookie(response) : response;
    }

    if (hasReauthAttempt) {
      const attempt = readDeletionReauthAttempt(reauthCookie);
      if (!attempt) {
        await supabase.auth.signOut({ scope: "local" });
        return clearReauthCookie(loginRedirect(appOrigin, "/dashboard", "deletion_reauth_invalid"));
      }

      const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
      const claims = claimsData?.claims as Record<string, unknown> | undefined;
      const authTime = Number(claims?.auth_time);
      const now = Math.floor(Date.now() / 1000);
      const hasGoogle = user.app_metadata?.provider === "google" ||
        (user.identities ?? []).some(identity => identity.provider === "google");
      const freshGoogleAuth = !claimsError && Number.isSafeInteger(authTime) &&
        authTime <= now + 30 && authTime >= attempt.startedAt - 5 && now - authTime <= 900;

      if (user.id !== attempt.ownerId || !hasGoogle || !freshGoogleAuth) {
        await supabase.auth.signOut({ scope: "local" });
        return clearReauthCookie(loginRedirect(appOrigin, "/dashboard", "deletion_reauth_account_mismatch"));
      }

      if (attempt.action === "request") {
        const { data, error: deletionError } = await supabase.rpc("request_site_deletion", { p_site_id: attempt.siteId });
        const row = Array.isArray(data) ? data[0] : null;
        const confirmed = !deletionError && row && typeof row.site_id === "string" &&
          row.site_id.toLowerCase() === attempt.siteId && row.status === "pending" &&
          typeof row.requested_at === "string" && Number.isFinite(Date.parse(row.requested_at)) &&
          typeof row.grace_until === "string" && Number.isFinite(Date.parse(row.grace_until));
        return clearReauthCookie(deletionRecoveryRedirect(appOrigin, confirmed ? "requested" : "failed"));
      }

      const { data, error: cancellationError } = await supabase.rpc("cancel_site_deletion", { p_site_id: attempt.siteId });
      return clearReauthCookie(deletionRecoveryRedirect(appOrigin, !cancellationError && data === true ? "restored" : "failed"));
    }
  } catch {
    const response = hasReauthAttempt
      ? deletionRecoveryRedirect(appOrigin, "failed")
      : loginRedirect(appOrigin, nextPath, "auth_callback_unavailable");
    return hasReauthAttempt ? clearReauthCookie(response) : response;
  }

  const destination = nextPath === "/update-password" ? new URL("/update-password", appOrigin) : new URL(nextPath, appOrigin);
  if (nextPath === "/update-password" && returnTo !== "/dashboard") destination.searchParams.set("next", returnTo);
  return NextResponse.redirect(destination);
}
