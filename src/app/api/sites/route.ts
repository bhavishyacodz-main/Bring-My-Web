import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSiteDraft } from "@/server/sites/create-site-draft";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import { classifySupabaseAuthFailure } from "@/lib/supabase/auth-failure";

export const dynamic = "force-dynamic";

const MAX_CREATE_REQUEST_BYTES = 4096;

function privateJson(body: unknown, requestId: string, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Request-Id": requestId,
    },
  });
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  if (!isSameOriginRequest(request)) {
    return privateJson({ code: "ORIGIN_NOT_ALLOWED", error: "This request origin is not allowed." }, requestId, 403);
  }

  let auth: { user: { id: string } | null } | null = null;
  let authError: unknown = null;
  try {
    const supabase = await createClient();
    const result = await supabase.auth.getUser();
    auth = result.data;
    authError = result.error;
  } catch {
    return privateJson({
      code: "AUTH_UNAVAILABLE",
      error: "Authentication is temporarily unavailable. Please try again shortly.",
    }, requestId, 503);
  }
  if (authError || !auth?.user) {
    const failure = classifySupabaseAuthFailure(authError);
    return privateJson({ code: failure.code, error: failure.message }, requestId, failure.status);
  }

  const contentType = request.headers.get("content-type")?.trim() ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return privateJson({ code: "JSON_REQUIRED", error: "Refresh this page and try again." }, requestId, 415);
  }

  const boundedBody = await readBoundedRequestText(request, MAX_CREATE_REQUEST_BYTES);
  if (!boundedBody.ok) {
    if (boundedBody.status === 413) {
      return privateJson({ code: "REQUEST_TOO_LARGE", error: "This request is too large. Shorten the website name and try again." }, requestId, 413);
    }
    if (boundedBody.status === 408) {
      return privateJson({ code: "REQUEST_BODY_TIMEOUT", error: "The request took too long. Retry safely; your original attempt will not create a duplicate." }, requestId, 408);
    }
    return privateJson({ code: "INVALID_REQUEST_BODY", error: "We could not read the website details. Refresh this page and try again." }, requestId, 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(boundedBody.text);
  } catch {
    return privateJson({ code: "INVALID_JSON", error: "Refresh this page and try again." }, requestId, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return privateJson({ code: "INVALID_CREATE_REQUEST", error: "A valid website creation request is required." }, requestId, 400);
  }

  const payload = body as Record<string, unknown>;
  const unknownFields = Object.keys(payload).some((key) => !["templateId", "name", "requestKey"].includes(key));
  if (unknownFields) {
    return privateJson({ code: "INVALID_CREATE_REQUEST", error: "This website creation request contains unsupported fields." }, requestId, 400);
  }
  if (typeof payload.templateId !== "string" || !payload.templateId.trim() || payload.templateId.length > 64) {
    return privateJson({ code: "INVALID_CREATE_REQUEST", error: "Choose an available website template.", fields: { templateId: "Choose an available website template." } }, requestId, 400);
  }
  if (typeof payload.name !== "string") {
    return privateJson({ code: "INVALID_CREATE_REQUEST", error: "Enter a website name.", fields: { name: "Enter a website name." } }, requestId, 400);
  }
  if (typeof payload.requestKey !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.requestKey)) {
    return privateJson({ code: "INVALID_CREATE_REQUEST", error: "Refresh the form and try again. Your website name has not been changed." }, requestId, 400);
  }

  try {
    const result = await createSiteDraft({
      ownerId: auth.user.id,
      templateId: payload.templateId,
      name: payload.name,
      requestKey: payload.requestKey,
    });
    if (!result.ok) {
      const status = result.reason === "invalid" ? 400 : result.reason === "limit" ? 409 : 404;
      const code = result.reason === "invalid" ? "INVALID_CREATE_REQUEST"
        : result.reason === "limit" ? "DRAFT_LIMIT_REACHED"
        : "TEMPLATE_UNAVAILABLE";
      return privateJson({ code, error: result.message, ...(result.field ? { fields: { [result.field]: result.message } } : {}), ...(result.reason === "limit" ? { recoveryPath: "/dashboard" } : {}) }, requestId, status);
    }
    return privateJson(result, requestId, result.existing === true ? 200 : 201);
  } catch {
    console.error("[site-create] outcome unconfirmed", { requestId, userId: auth.user.id });
    return privateJson({
      code: "SITE_CREATION_UNCONFIRMED",
      error: "We couldn't confirm whether your draft was created. Retry the same request; the original request key prevents duplicate websites.",
      supportReference: requestId,
    }, requestId, 503);
  }
}
