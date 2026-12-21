import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/server/auth/app-url";

function getSafeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/dashboard";
  }

  return value;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const nextPath = getSafeNextPath(request.nextUrl.searchParams.get("next"));
  const appOrigin = getAppOrigin();

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=auth_callback_failed&next=" + encodeURIComponent(nextPath), appOrigin));
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      return NextResponse.redirect(new URL("/login?error=auth_callback_failed", appOrigin));
    }
  } catch {
    // Provider/network failures must not leak internals or become unhandled 500s.
    return NextResponse.redirect(new URL("/login?error=auth_callback_failed", appOrigin));
  }

  return NextResponse.redirect(new URL(nextPath, appOrigin));
}
