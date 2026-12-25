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

function logCallbackFailure(requestId: string, operation: string, category: string, startedAt: number) {
  // Deliberately omit provider payloads, OAuth codes, tokens, cookies and user identifiers.
  console.error("[auth.callback]", {
    requestId,
    operation,
    category,
    durationMs: Math.max(0, Date.now() - startedAt),
  });
}

function loginRedirect(origin: string, nextPath: string, error: string) {
  const url = new URL("/login", origin);
  url.searchParams.set("error", error);
  if (nextPath !== "/dashboard") url.searchParams.set("next", nextPath);
  return NextResponse.redirect(url);
}

function deletionRecoveryRedirect(
  origin: string,
  result: "requested" | "restored" | "failed",
  reason?: "verification_expired" | "verification_unavailable" | "account_mismatch" | "provider_cancelled" | "operation_unavailable",
) {
  const url = new URL("/dashboard", origin);
  url.searchParams.set("deletion-recovery", result);
  if (reason) url.searchParams.set("deletion-error", reason);
  return NextResponse.redirect(url);
}

function isTransientAuthFailure(error: { status?: number } | null | undefined) {
  const status = error?.status;
  return status === undefined || status === 0 || status === 408 || status === 429 || status >= 500;
}

async function completeDeletionReauth(
  supabase: Awaited<ReturnType<typeof createClient>>,
  attempt: DeletionReauthAttempt,
  origin: string,
) {
  // These reads are independent after the authorization code has been exchanged.
  const [userResult, claimsResult] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.getClaims(),
  ]);
  const user = userResult.data.user;
  const claims = claimsResult.data?.claims as Record<string, unknown> | undefined;
  const now = Math.floor(Date.now() / 1000);
  const authTime = Number(claims?.auth_time);
  const hasGoogle = Boolean(user && (
    user.app_metadata?.provider === "google" ||
    (user.identities ?? []).some(identity => identity.provider === "google")
  ));

  if (userResult.error || claimsResult.error) {
    const transient = isTransientAuthFailure(userResult.error) || isTransientAuthFailure(claimsResult.error);
    if (transient) return deletionRecoveryRedirect(origin, "failed", "verification_unavailable");
    // A failed verification is not proof of an account mismatch. Keep the
    // session intact and require a fresh verification attempt.
    return deletionRecoveryRedirect(origin, "failed", "verification_expired");
  }

  if (!user) {
    return deletionRecoveryRedirect(origin, "failed", "verification_expired");
  }

  if (user.id !== attempt.ownerId || !hasGoogle) {
    // Sign out only after a successful identity read confirms the wrong account
    // or absence of the required Google identity.
    await supabase.auth.signOut({ scope: "local" });
    return loginRedirect(origin, "/dashboard", "deletion_reauth_account_mismatch");
  }

  const attemptIsFresh = attempt.startedAt <= now + 5 && now - attempt.startedAt <= 300;
  const freshGoogleAuthentication = Number.isSafeInteger(authTime) &&
    authTime <= now + 30 && authTime >= attempt.startedAt - 5 && now - authTime <= 900;
  if (!attemptIsFresh || !freshGoogleAuthentication) {
    return deletionRecoveryRedirect(origin, "failed", "verification_expired");
  }

  if (attempt.action === "request") {
    const { data, error } = await supabase.rpc("request_site_deletion", { p_site_id: attempt.siteId });
    const row = Array.isArray(data) ? data[0] : null;
    const confirmed = !error && row && typeof row.site_id === "string" &&
      row.site_id.toLowerCase() === attempt.siteId.toLowerCase() && row.status === "pending" &&
      typeof row.requested_at === "string" && Number.isFinite(Date.parse(row.requested_at)) &&
      typeof row.grace_until === "string" && Number.isFinite(Date.parse(row.grace_until));
    return deletionRecoveryRedirect(origin, confirmed ? "requested" : "failed", error ? "operation_unavailable" : undefined);
  }

  const { data, error } = await supabase.rpc("cancel_site_deletion", { p_site_id: attempt.siteId });
  return deletionRecoveryRedirect(origin, !error && data === true ? "restored" : "failed", error ? "operation_unavailable" : undefined);
}

export async function GET(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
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
    if (providerError || !code) {
      logCallbackFailure(requestId, "deletion_provider_callback", providerError === "access_denied" ? "provider_cancelled" : "missing_code", startedAt);
      return clearReauthCookie(deletionRecoveryRedirect(appOrigin, "failed", providerError === "access_denied" ? "provider_cancelled" : "verification_expired"));
    }
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const transient = isTransientAuthFailure(error);
        logCallbackFailure(requestId, "deletion_exchange_code", transient ? "temporary_failure" : "rejected", startedAt);
        const reason = transient ? "verification_unavailable" : "verification_expired";
        return clearReauthCookie(deletionRecoveryRedirect(appOrigin, "failed", reason));
      }
      const response = await completeDeletionReauth(supabase, attempt as DeletionReauthAttempt, appOrigin);
      return clearReauthCookie(response);
    } catch {
      logCallbackFailure(requestId, "deletion_callback", "unexpected_failure", startedAt);
      return clearReauthCookie(deletionRecoveryRedirect(appOrigin, "failed", "verification_unavailable"));
    }
  }

  const finishNormal = (response: NextResponse) => cookieValue ? clearReauthCookie(response) : response;
  const providerError = params.get("error");
  if (providerError) {
    logCallbackFailure(requestId, "provider_callback", providerError === "access_denied" ? "provider_cancelled" : "provider_error", startedAt);
    return finishNormal(providerError === "access_denied"
      ? loginRedirect(appOrigin, nextPath, "auth_callback_cancelled")
      : loginRedirect(appOrigin, nextPath, "auth_callback_unavailable"));
  }

  const code = params.get("code");
  if (!code) {
    logCallbackFailure(requestId, "exchange_code", "missing_code", startedAt);
    return finishNormal(loginRedirect(appOrigin, nextPath, "auth_callback_failed"));
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const temporary = isTransientAuthFailure(error);
      logCallbackFailure(requestId, "exchange_code", temporary ? "temporary_failure" : "rejected", startedAt);
      return finishNormal(loginRedirect(appOrigin, nextPath, temporary ? "auth_callback_unavailable" : "auth_callback_failed"));
    }
    const { data: { user }, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !user) {
      logCallbackFailure(requestId, "get_user", sessionError ? "session_lookup_failed" : "missing_user", startedAt);
      return finishNormal(loginRedirect(appOrigin, nextPath, "auth_callback_failed"));
    }
  } catch {
    logCallbackFailure(requestId, "normal_callback", "unexpected_failure", startedAt);
    return finishNormal(loginRedirect(appOrigin, nextPath, "auth_callback_unavailable"));
  }

  const destination = nextPath === "/update-password" ? new URL("/update-password", appOrigin) : new URL(nextPath, appOrigin);
  if (nextPath === "/update-password" && returnTo !== "/dashboard") destination.searchParams.set("next", returnTo);
  return finishNormal(NextResponse.redirect(destination));
}
