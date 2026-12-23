import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export function shouldUseSessionProxy(pathname: string): boolean {
  return !(
    pathname === "/s" ||
    pathname.startsWith("/s/") ||
    pathname === "/api/public" ||
    pathname.startsWith("/api/public/")
  );
}

export async function proxy(request: NextRequest) {
  // Published customer websites and their public APIs do not need an
  // authenticated BringMyWeb session. Keep private routes on the normal
  // Supabase refresh path and retain server-side getUser() authorization.
  if (!shouldUseSessionProxy(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|s(?:/|$)|api/public(?:/|$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
