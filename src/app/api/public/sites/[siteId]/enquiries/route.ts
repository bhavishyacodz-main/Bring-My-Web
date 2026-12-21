import { NextResponse } from "next/server";
import { createPublicSupabaseClient } from "@/server/sites/public-supabase-client";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9().\-\s]{5,30}$/;

type EnquiryPayload = { name: string; email: string; phone: string; message: string; consent: boolean; website: string };

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }

  const { siteId } = await context.params;
  if (!UUID_PATTERN.test(siteId)) {
    return NextResponse.json({ error: "This published website is unavailable." }, { status: 404 });
  }

  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > 12_000)) {
    return NextResponse.json({ error: "The enquiry is too large." }, { status: 413 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "A valid enquiry is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "The enquiry details are invalid." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  const allowed = ["name", "email", "phone", "message", "consent", "website"];
  if (Object.keys(payload).some((key) => !allowed.includes(key)) ||
      ["name", "email", "phone", "message", "website"].some((key) => typeof payload[key] !== "string") ||
      typeof payload.consent !== "boolean") {
    return NextResponse.json({ error: "The enquiry details are invalid." }, { status: 400 });
  }

  const enquiry: EnquiryPayload = {
    name: String(payload.name ?? "").trim(),
    email: String(payload.email ?? "").trim().toLowerCase(),
    phone: String(payload.phone ?? "").trim(),
    message: String(payload.message ?? "").trim(),
    consent: payload.consent === true,
    website: String(payload.website ?? "").trim(),
  };
  if (!enquiry.consent || !enquiry.name || enquiry.name.length > 100 ||
      enquiry.email.length > 254 || enquiry.phone.length > 30 || enquiry.message.length > 4000 ||
      (!enquiry.email && !enquiry.phone) ||
      (enquiry.email && !EMAIL_PATTERN.test(enquiry.email)) ||
      (enquiry.phone && !PHONE_PATTERN.test(enquiry.phone))) {
    return NextResponse.json({ error: "Please check your name and contact details, then try again." }, { status: 400 });
  }

  try {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase.rpc("submit_public_site_enquiry", {
      p_site_id: siteId.toLowerCase(),
      p_name: enquiry.name,
      p_email: enquiry.email,
      p_phone: enquiry.phone,
      p_message: enquiry.message,
      p_consent: enquiry.consent,
      p_honeypot: enquiry.website,
    });
    if (error) {
      if (error.code === "P0001") {
        return NextResponse.json({ error: "This form has received too many enquiries. Please try again later." }, { status: 429 });
      }
      if (error.code === "22023") {
        return NextResponse.json({ error: "Please check your enquiry details, then try again." }, { status: 400 });
      }
      return NextResponse.json({ error: "Enquiry delivery is temporarily unavailable. Please try again later." }, { status: 503 });
    }
    if (data !== true) {
      return NextResponse.json({ error: "This published enquiry form is unavailable." }, { status: 404 });
    }
    return NextResponse.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Enquiry delivery is temporarily unavailable. Please try again later." }, { status: 503 });
  }
}
