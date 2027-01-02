import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

const PUBLIC_STATIC_FILE = /\.(?:avif|svg|png|jpe?g|gif|webp|css|m?js|woff2?|ttf|otf|eot)$/i;

export function shouldUseSessionProxy(pathname: string): boolean {
  return !(
    pathname === "/" ||
    pathname === "/api/auth/signout" ||
    pathname === "/api/billing/razorpay/webhook" ||
    pathname === "/api/internal/billing/reconcile" ||
    pathname === "/s" ||
    pathname.startsWith("/s/") ||
    pathname === "/api/public" ||
    pathname.startsWith("/api/public/") ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    PUBLIC_STATIC_FILE.test(pathname)
  );
}

export async function proxy(request: NextRequest) {
  // The static homepage, published customer websites and public APIs do not need an
  // authenticated BringMyWeb session. Keep private routes on the normal
  // Supabase refresh path and retain server-side getUser() authorization.
  if (!shouldUseSessionProxy(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|s(?:/|$)|api/public(?:/|$)|.*\\.(?:avif|svg|png|jpe?g|gif|webp|css|m?js|woff2?|ttf|otf|eot)$).*)",
  ],
};
