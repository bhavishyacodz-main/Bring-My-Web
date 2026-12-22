import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";
import { getSafeNextPath } from "@/server/auth/safe-next-path";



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
