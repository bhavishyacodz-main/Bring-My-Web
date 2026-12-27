import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "This request origin is not allowed." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Sign-out should not depend on the Supabase Auth network being reachable.
  // Remove this browser's SSR session cookies locally; this prevents the
  // current device from reusing its session even during an Auth service outage.
  const response = NextResponse.json(
    { success: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  const secure = new URL(request.url).protocol === "https:";
  for (const cookie of request.cookies.getAll()) {
    if (!/^sb-.+-auth-token(?:\.\d+)?$/.test(cookie.name)) continue;
    response.cookies.set(cookie.name, "", {
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      httpOnly: true,
      sameSite: "lax",
      secure,
    });
  }

  return response;
}
