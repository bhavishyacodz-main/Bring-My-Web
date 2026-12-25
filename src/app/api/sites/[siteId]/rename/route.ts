import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4_096;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function mapRpcError(error: { code?: string } | null) {
  if (error?.code === "P0002") return json({ error: "This website is unavailable." }, 404);
  if (error?.code === "22023") return json({ error: "Enter a website name between 1 and 80 characters." }, 400);
  if (error?.code === "55000") return json({ error: "Restore this website before renaming it." }, 409);
  if (error?.code === "42501") return json({ error: "Sign in again before renaming this website." }, 401);
  return json({ error: "The website name could not be updated. Please try again." }, 500);
}

export async function PATCH(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) return json({ error: "This request origin is not allowed." }, 403);

  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) return json({ error: "The website identifier is invalid." }, 400);

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return json({ error: "Authentication required." }, 401);

  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")?.trim() ?? "")) {
    return json({ error: "A JSON request is required." }, 415);
  }

  const bounded = await readBoundedRequestText(request, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return bounded.status === 413
      ? json({ error: "The website name request is too large." }, 413)
      : json({ error: "A valid website name is required." }, bounded.status === 408 ? 408 : 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(bounded.text);
  } catch {
    return json({ error: "A valid JSON request is required." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "A website name is required." }, 400);
  }
  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).length !== 1 || typeof payload.name !== "string") {
    return json({ error: "A website name is required." }, 400);
  }
  if (/[\u0000-\u001f\u007f]/u.test(payload.name)) {
    return json({ error: "Enter a website name without control characters." }, 400);
  }
  const name = payload.name.trim().replace(/\s+/gu, " ");
  const length = Array.from(name).length;
  if (length < 1 || length > 80) {
    return json({ error: "Enter a website name between 1 and 80 printable characters." }, 400);
  }

  const { data, error } = await supabase.rpc("rename_site", {
    p_site_id: siteId.toLowerCase(),
    p_name: name,
  });
  if (error) return mapRpcError(error);

  const row = Array.isArray(data) ? data[0] : null;
  if (!row || typeof row.site_id !== "string" || row.site_id.toLowerCase() !== siteId.toLowerCase() ||
      row.name !== name || typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at))) {
    return json({ error: "The website name update could not be confirmed. Refresh My Sites before retrying." }, 503);
  }

  return json({ ok: true, siteId: row.site_id, name: row.name, updatedAt: row.updated_at });
}
