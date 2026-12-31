import { NextResponse } from "next/server";
import { createPublicSupabaseClient } from "@/server/sites/public-supabase-client";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9().\-\s]{5,30}$/;

type EnquiryPayload = { name: string; email: string; phone: string; message: string; consent: boolean; website: string; submissionId: string };

async function readBoundedBody(request: Request): Promise<string | null> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 12_000) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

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

  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")?.trim() ?? "")) {
    return NextResponse.json({ error: "A JSON enquiry is required." }, { status: 415 });
  }
  const rawBody = await readBoundedBody(request);
  if (rawBody === null) return NextResponse.json({ error: "The enquiry is too large or could not be read." }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(rawBody); } catch {
    return NextResponse.json({ error: "A valid enquiry is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "The enquiry details are invalid." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  const allowed = ["name", "email", "phone", "message", "consent", "website", "submissionId", "formId", "answers"];
  if (Object.keys(payload).some((key) => !allowed.includes(key)) ||
      ["name", "email", "phone", "message", "website", "submissionId"].some((key) => typeof payload[key] !== "string") ||
      typeof payload.consent !== "boolean") {
    return NextResponse.json({ error: "The enquiry details are invalid." }, { status: 400 });
  }

  const modular = Object.hasOwn(payload,"formId") || Object.hasOwn(payload,"answers");
  if(modular && (typeof payload.formId !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(payload.formId) || !Object.hasOwn(payload,"answers"))) return NextResponse.json({error:"Invalid form details."},{status:400});
  const enquiry: EnquiryPayload = {
    name: String(payload.name ?? "").trim(),
    email: String(payload.email ?? "").trim().toLowerCase(),
    phone: String(payload.phone ?? "").trim(),
    message: String(payload.message ?? "").trim(),
    consent: payload.consent === true,
    website: String(payload.website ?? "").trim(),
    submissionId: String(payload.submissionId ?? "").trim(),
  };
  const phoneDigits = enquiry.phone.replace(/\D/g, "");
  if (!UUID_PATTERN.test(enquiry.submissionId)) {
    return NextResponse.json({ error: "Please refresh the page and try submitting your enquiry again." }, { status: 400 });
  }
  if (!enquiry.consent) {
    return NextResponse.json({ error: "Please confirm that the website owner may use your details to respond." }, { status: 400 });
  }
  if (!enquiry.name || enquiry.name.length > 100) {
    return NextResponse.json({ error: "Please enter your name." }, { status: 400 });
  }
  if (enquiry.email.length > 254 || (enquiry.email && !EMAIL_PATTERN.test(enquiry.email))) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }
  if (enquiry.phone.length > 30 || (enquiry.phone && (!PHONE_PATTERN.test(enquiry.phone) || phoneDigits.length < 8 || phoneDigits.length > 15))) {
    return NextResponse.json({ error: "Please enter a valid phone number with 8 to 15 digits." }, { status: 400 });
  }
  if (!enquiry.email && !enquiry.phone) {
    return NextResponse.json({ error: "Please provide an email address or phone number so the owner can respond." }, { status: 400 });
  }
  if (enquiry.message.length > 4000) {
    return NextResponse.json({ error: "Please keep your message under 4,000 characters." }, { status: 400 });
  }

  try {
    if(modular){
      if (!enquiry.phone) return NextResponse.json({error:"Please provide your phone number."},{status:400});
      const {getPublicSitePublication}=await import("@/server/sites/public-site");
      const {snapshot}=await import("@/features/designs/package");
      const {designFor}=await import("@/features/templates/instant/model");
      const {studioFormMessage}=await import("@/features/designs/forms");
      const publication=await getPublicSitePublication(siteId);
      const base=publication && designFor(publication.templateId);
      const spec=publication && base ? snapshot(publication.document,base.slug) : undefined;
      const form=spec?.forms?.find(item=>item.id===payload.formId);
      if(!form) return NextResponse.json({error:"This published form is unavailable. Refresh the website."},{status:404});
      try {enquiry.message=studioFormMessage(form,payload.answers);} catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Invalid answers."},{status:400});}
      if(enquiry.message.length>4000) return NextResponse.json({error:"The answers are too long."},{status:400});
    }
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase.rpc("submit_public_site_enquiry", {
      p_site_id: siteId.toLowerCase(),
      p_name: enquiry.name,
      p_email: enquiry.email,
      p_phone: enquiry.phone,
      p_message: enquiry.message,
      p_consent: enquiry.consent,
      p_honeypot: enquiry.website,
      p_submission_id: enquiry.submissionId,
    });
    if (error) {
      if (error.code === "P0001" && (error.message?.includes("SITE_ENQUIRY_LIMIT_EXCEEDED") || error.message?.includes("Enquiry rate limit reached"))) {
        return NextResponse.json({ error: "Too many enquiries have been sent recently. Please wait before trying again." }, { status: 429 });
      }
      if (error.code === "P0001" && error.message?.includes("PUBLISH_ENTITLEMENT_REQUIRED")) {
        return NextResponse.json({ error: "This website is no longer accepting public enquiries." }, { status: 410 });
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
