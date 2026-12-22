import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      return NextResponse.json(
        { error: "We couldn't sign you out right now. Please try again." },
        { status: 503 },
      );
    }
  } catch {
    return NextResponse.json(
      { error: "We couldn't sign you out right now. Please try again." },
      { status: 503 },
    );
  }

  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
