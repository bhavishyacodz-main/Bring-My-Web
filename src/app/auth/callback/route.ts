import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

function loginRedirect(origin: string, nextPath: string, error: string) {
  const url = new URL("/login", origin);
  url.searchParams.set("error", error);
  if (nextPath !== "/dashboard") url.searchParams.set("next", nextPath);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const appOrigin = getAppOrigin();
  const nextPath = getSafeNextPath(params.get("next"), appOrigin);
  const returnTo = getSafeNextPath(params.get("returnTo"), appOrigin);
  const providerError = params.get("error");
  if (providerError) {
    if (providerError === "access_denied") return loginRedirect(appOrigin, nextPath, "auth_callback_cancelled");
    return loginRedirect(appOrigin, nextPath, "auth_callback_unavailable");
  }

  const code = params.get("code");
  if (!code) return loginRedirect(appOrigin, nextPath, "auth_callback_failed");

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const temporary = error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500;
      return loginRedirect(appOrigin, nextPath, temporary ? "auth_callback_unavailable" : "auth_callback_failed");
    }
    const { data: { user }, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !user) return loginRedirect(appOrigin, nextPath, "auth_callback_failed");
  } catch {
    return loginRedirect(appOrigin, nextPath, "auth_callback_unavailable");
  }

  const destination = nextPath === "/update-password" ? new URL("/update-password", appOrigin) : new URL(nextPath, appOrigin);
  if (nextPath === "/update-password" && returnTo !== "/dashboard") destination.searchParams.set("next", returnTo);
  return NextResponse.redirect(destination);
}
