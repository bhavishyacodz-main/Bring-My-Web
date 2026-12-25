import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveSiteDraft } from "@/server/sites/save-site-draft";
import { getSiteDraftForUser } from "@/server/sites/get-site-draft";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import { classifySupabaseAuthFailure } from "@/lib/supabase/auth-failure";

export const dynamic = "force-dynamic";

const MAX_REQUEST_BYTES = 1_100_000;

function privateJson(body: unknown, requestId: string, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Request-Id": requestId,
    },
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ siteId: string }> }
) {
  const requestId = crypto.randomUUID();
  let userId: string;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      const failure = classifySupabaseAuthFailure(error);
      return privateJson({ code: failure.code, error: failure.message }, requestId, failure.status);
    }
    userId = data.user.id;
  } catch {
    return privateJson({
      code: "AUTH_UNAVAILABLE",
      error: "Authentication is temporarily unavailable. Please try again shortly.",
    }, requestId, 503);
  }

  const { siteId } = await context.params;
  try {
    const draft = await getSiteDraftForUser(userId, siteId);
    if (!draft) {
      return privateJson({ code: "SITE_DRAFT_NOT_FOUND", error: "This website draft is unavailable." }, requestId, 404);
    }
    return privateJson({
      revision: draft.revision,
      updatedAt: draft.updatedAt,
      document: draft.document,
    }, requestId);
  } catch {
    console.error("[draft-read] load failed", { requestId, siteId });
    return privateJson({
      code: "DRAFT_READ_UNCONFIRMED",
      error: "The latest saved draft could not be checked. Keep this editor open and try again.",
      supportReference: requestId,
    }, requestId, 503);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ siteId: string }> }
) {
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
    return privateJson({ code: "JSON_REQUIRED", error: "A JSON request is required." }, requestId, 415);
  }

  const boundedBody = await readBoundedRequestText(request, MAX_REQUEST_BYTES);
  if (!boundedBody.ok) {
    if (boundedBody.status === 413) {
      return privateJson({
        code: "DRAFT_TOO_LARGE",
        error: "The draft document exceeds the 1 MB save limit.",
      }, requestId, 413);
    }
    if (boundedBody.status === 408) {
      return privateJson({
        code: "REQUEST_BODY_TIMEOUT",
        error: "The draft request took too long to upload. Retry the save.",
      }, requestId, 408);
    }
    return privateJson({
      code: "INVALID_REQUEST_BODY",
      error: "A valid JSON draft payload is required.",
    }, requestId, 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(boundedBody.text);
  } catch {
    return privateJson({ code: "INVALID_JSON", error: "A valid JSON draft payload is required." }, requestId, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return privateJson({ code: "INVALID_DRAFT_PAYLOAD", error: "A valid draft payload is required." }, requestId, 400);
  }

  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).some((key) => !["expectedRevision", "document"].includes(key)) ||
      !Number.isSafeInteger(payload.expectedRevision) || Number(payload.expectedRevision) < 0 ||
      !("document" in payload)) {
    return privateJson({ code: "INVALID_DRAFT_PAYLOAD", error: "The draft payload is invalid." }, requestId, 400);
  }

  const { siteId } = await context.params;
  try {
    const result = await saveSiteDraft({
      userId: auth.user.id,
      siteId,
      expectedRevision: Number(payload.expectedRevision),
      document: payload.document,
    });

    if (result.ok) return privateJson(result, requestId);
    const status = result.reason === "not-found" ? 404 : result.reason === "conflict" ? 409 : result.reason === "too-large" ? 413 : result.reason === "invalid" ? 400 : 422;
    const code = result.reason === "not-found" ? "SITE_DRAFT_NOT_FOUND"
      : result.reason === "conflict" ? "DRAFT_REVISION_CONFLICT"
      : result.reason === "too-large" ? "DRAFT_TOO_LARGE"
      : result.reason === "invalid" ? "INVALID_DRAFT_DOCUMENT"
      : "DRAFT_SAVE_REJECTED";
    return privateJson({ ...result, code }, requestId, status);
  } catch (cause) {
    const failure = cause && typeof cause === "object"
      ? cause as { name?: unknown; code?: unknown }
      : null;
    console.error("[draft-save] persistence failed", {
      requestId,
      siteId,
      errorName: typeof failure?.name === "string" ? failure.name : "UnknownError",
      errorCode: typeof failure?.code === "string" ? failure.code : undefined,
    });
    return privateJson({
      code: "DRAFT_SAVE_UNCONFIRMED",
      error: "The draft could not be saved or confirmed. Reopen this website to check the latest server-saved revision before retrying. Contact support with this reference if the issue continues.",
      supportReference: requestId,
    }, requestId, 503);
  }
}
