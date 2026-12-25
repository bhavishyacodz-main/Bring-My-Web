import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIONS = new Set(["read", "unread", "replied", "unreplied", "archive", "restore"]);

export async function GET(_request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  const user = await requireUser();
  const { enquiryId } = await context.params;
  if (!UUID_PATTERN.test(enquiryId)) {
    return NextResponse.json({ error: "This enquiry is unavailable." }, { status: 404, headers: { "Cache-Control": "no-store" } });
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
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
  if (!data) {
    return NextResponse.json({ error: "This enquiry is unavailable." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (typeof data.message !== "string") {
    return NextResponse.json({ error: "The enquiry message is incomplete." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ message: data.message }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403, headers: { "Cache-Control": "no-store" } });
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
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("update_site_enquiry_workflow", {
    p_enquiry_id: enquiryId,
    p_action: action,
  });

  if (error) {
    return NextResponse.json({ error: "We could not update this enquiry. Please try again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (data !== true) {
    return NextResponse.json({ error: "This enquiry is unavailable." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  // Re-read the owner-scoped record after the RPC so the client receives authoritative state.
  const { data: workflow, error: workflowError } = await supabase
    .from("site_enquiries")
    .select("read_at, replied_at, archived_at")
    .eq("id", enquiryId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (workflowError || !workflow) {
    return NextResponse.json({ error: "The update may have succeeded, but its status could not be confirmed. Refresh the inbox." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
  return NextResponse.json({ ok: true, workflow }, { headers: { "Cache-Control": "no-store" } });
}
