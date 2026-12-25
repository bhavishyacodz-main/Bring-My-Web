import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIONS = new Set(["read", "unread", "replied", "unreplied", "archive", "restore"]);

export async function GET(request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }
  const user = await requireUser();
  const { enquiryId } = await context.params;
  if (!UUID_PATTERN.test(enquiryId)) {
    return NextResponse.json({ error: "This enquiry is unavailable." }, { status: 404 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_enquiries")
    .select("message")
    .eq("id", enquiryId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: "The enquiry message could not be loaded." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (!data) {
    return NextResponse.json({ error: "This enquiry is unavailable." }, { status: 404 });
  }
  return NextResponse.json({ message: data.message ?? "" }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }
  const user = await requireUser();
  const { enquiryId } = await context.params;
  if (!UUID_PATTERN.test(enquiryId)) {
    return NextResponse.json({ error: "This enquiry is unavailable." }, { status: 404 });
  }
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Choose a valid enquiry action." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      typeof (body as Record<string, unknown>).action !== "string" ||
      !ACTIONS.has((body as Record<string, string>).action)) {
    return NextResponse.json({ error: "Choose a valid enquiry action." }, { status: 400 });
  }

  const action = (body as { action: string }).action;
  const timestamp = new Date().toISOString();
  const changes = action === "read" ? { read_at: timestamp }
    : action === "unread" ? { read_at: null }
    : action === "replied" ? { replied_at: timestamp }
    : action === "unreplied" ? { replied_at: null }
    : action === "archive" ? { archived_at: timestamp }
    : { archived_at: null };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_enquiries")
    .update(changes)
    .eq("id", enquiryId)
    .eq("owner_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "We could not update this enquiry. Please try again." }, { status: 503 });
  }
  if (!data) {
    return NextResponse.json({ error: "This enquiry is unavailable." }, { status: 404 });
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
