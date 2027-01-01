import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import { isCustomPublicLinkSlug, normalizePublicLinkSlug } from "@/features/sites/public-link-slug";

export const dynamic = "force-dynamic";
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});
const invalid = "Use 3–48 lowercase letters, numbers or hyphen-separated words. Choose an address without a reserved ID suffix.";

export async function PATCH(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) return json({ error: "This request origin is not allowed." }, 403);
  const { siteId } = await context.params;
  if (!UUID.test(siteId)) return json({ error: "Invalid website identifier." }, 400);
  const client = await createClient();
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) return json({ error: "Authentication required." }, 401);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")?.trim() ?? "")) {
    return json({ error: "A JSON request is required." }, 415);
  }
  const bounded = await readBoundedRequestText(request, 4096);
  if (!bounded.ok) return json({ error: "The address request could not be read." }, bounded.status);
  let payload: unknown;
  try { payload = JSON.parse(bounded.text); } catch { return json({ error: invalid }, 400); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      Object.keys(payload).length !== 1 || !("slug" in payload) || typeof payload.slug !== "string") {
    return json({ error: invalid }, 400);
  }
  // Reject control characters before trimming and normalizing ASCII input.
  if (!/^[a-zA-Z0-9 -]+$/.test(payload.slug)) return json({ error: invalid }, 400);
  const slug = normalizePublicLinkSlug(payload.slug);
  if (!isCustomPublicLinkSlug(slug)) return json({ error: invalid }, 400);
  const { data, error } = await client.rpc("change_site_public_link", { p_site_id: siteId.toLowerCase(), p_slug: slug });
  if (error) {
    switch (error.code) {
      case "P0002": return json({ error: "This website is unavailable." }, 404);
      case "23505": return json({ error: "This address is already reserved. Try another." }, 409);
      case "55000": return json({ error: "Publish or restore this website before changing its address." }, 409);
      case "54000": return json({ error: "You have used all five custom addresses. You can reuse a previous address." }, 409);
      case "22023": return json({ error: invalid }, 400);
      case "42501": return json({ error: "Sign in again before changing your website address." }, 401);
      default: return json({ error: "The address could not be updated. Refresh My Sites before retrying." }, 503);
    }
  }
  const row = Array.isArray(data) ? data[0] : null;
  if (!row || row.site_id !== siteId.toLowerCase() || row.public_slug !== slug) {
    return json({ error: "The address change could not be confirmed. Refresh My Sites before retrying." }, 503);
  }
  return json({ ok: true, siteId: row.site_id, publicSlug: row.public_slug });
}
