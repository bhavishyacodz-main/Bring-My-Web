import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";

function getSafeNextPath(value: string | null, appOrigin: string): string {
  if (!value || !value.startsWith("/") || value.includes("\\") ||
      Array.from(value).some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      })) {
    return "/dashboard";
  }

  try {
    const origin = new URL(appOrigin).origin;
    const target = new URL(value, origin);
    if (target.origin !== origin) return "/dashboard";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/dashboard";
  }
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const appOrigin = getAppOrigin();
  const nextPath = getSafeNextPath(request.nextUrl.searchParams.get("next"), appOrigin);

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=auth_callback_failed&next=" + encodeURIComponent(nextPath), appOrigin));
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      return NextResponse.redirect(new URL("/login?error=auth_callback_failed&next=" + encodeURIComponent(nextPath), appOrigin));
    }
  } catch {
    // Provider/network failures must not leak internals or become unhandled 500s.
    return NextResponse.redirect(new URL("/login?error=auth_callback_failed&next=" + encodeURIComponent(nextPath), appOrigin));
  }

  return NextResponse.redirect(new URL(nextPath, appOrigin));
}
