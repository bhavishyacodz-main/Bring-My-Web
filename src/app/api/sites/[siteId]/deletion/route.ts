import { NextResponse } from "next/server";
import {verifiedAuthenticationTime} from "@/server/auth/recent-auth";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Context = { params: Promise<{ siteId: string }> };

const RECENT_AUTH_SECONDS = 15 * 60;

async function hasRecentAuthentication(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.auth.getClaims();
  const authTime = verifiedAuthenticationTime(data?.claims);
  const now = Math.floor(Date.now() / 1000);
  return !error && Number.isSafeInteger(authTime) && authTime <= now && now - authTime <= RECENT_AUTH_SECONDS;
}

function failure(error: { code?: string } | null, fallback: string) {
  if (error?.code === "P0002") {
    return NextResponse.json({ error: "This website is unavailable." }, {
      status: 404, headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (error?.code === "55000") {
    return NextResponse.json({ error: "The deletion recovery window has expired." }, {
      status: 409, headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (error?.code === "42501") {
    return NextResponse.json({ error: "Authentication required." }, {
      status: 401, headers: { "Cache-Control": "private, no-store" },
    });
  }
  return NextResponse.json({ error: fallback }, {
    status: 500, headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, {
      status: 403, headers: { "Cache-Control": "private, no-store" },
    });
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, {
      status: 401, headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (!await hasRecentAuthentication(supabase)) {
    return NextResponse.json({ error: "Reauthenticate before changing the website deletion request." }, {
      status: 403, headers: { "Cache-Control": "private, no-store" },
    });
  }

  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) {
    return NextResponse.json({ error: "The website identifier is invalid." }, {
      status: 400, headers: { "Cache-Control": "private, no-store" },
    });
  }
  const { data, error } = await supabase.rpc("request_site_deletion", { p_site_id: siteId.toLowerCase() });
  if (error) return failure(error, "The website deletion request could not be created.");
  const row = Array.isArray(data) ? data[0] : null;
  if (!row || typeof row.site_id !== "string" || row.site_id.toLowerCase() !== siteId.toLowerCase() || row.status !== "pending" ||
      typeof row.requested_at !== "string" || typeof row.grace_until !== "string" ||
      typeof row.already_pending !== "boolean") {
    return NextResponse.json({ error: "The deletion request could not be confirmed." }, {
      status: 500, headers: { "Cache-Control": "private, no-store" },
    });
  }

  return NextResponse.json({
    ok: true,
    status: "pending",
    requestedAt: row.requested_at,
    graceUntil: row.grace_until,
    alreadyPending: row.already_pending,
  }, {
    status: row.already_pending ? 200 : 202,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function DELETE(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, {
      status: 403, headers: { "Cache-Control": "private, no-store" },
    });
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Authentication required." }, {
      status: 401, headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (!await hasRecentAuthentication(supabase)) {
    return NextResponse.json({ error: "Reauthenticate before changing the website deletion request." }, {
      status: 403, headers: { "Cache-Control": "private, no-store" },
    });
  }

  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) {
    return NextResponse.json({ error: "The website identifier is invalid." }, {
      status: 400, headers: { "Cache-Control": "private, no-store" },
    });
  }
  const { data, error } = await supabase.rpc("cancel_site_deletion", { p_site_id: siteId.toLowerCase() });
  if (error) return failure(error, "The website deletion request could not be cancelled.");
  if (data !== true) {
    return NextResponse.json({ error: "There is no active deletion request to cancel." }, {
      status: 409, headers: { "Cache-Control": "private, no-store" },
    });
  }
  return NextResponse.json({ ok: true, status: "cancelled" }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
