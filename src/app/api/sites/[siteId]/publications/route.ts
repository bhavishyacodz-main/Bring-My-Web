import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import { classifySupabaseAuthFailure } from "@/lib/supabase/auth-failure";
import { listSitePublications, publishSiteSnapshot } from "@/server/sites/publications";

export const dynamic = "force-dynamic";

const MAX_PUBLICATION_REQUEST_BYTES = 4096;

function privateJson(body: unknown, requestId: string, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Request-Id": requestId,
    },
  });
}

async function getAuthenticatedUser() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      const failure = classifySupabaseAuthFailure(error);
      return { supabase: null, user: null, failure };
    }
    return { supabase, user: data.user, failure: null };
  } catch {
    return {
      supabase: null,
      user: null,
      failure: {
        status: 503 as const,
        code: "AUTH_UNAVAILABLE" as const,
        message: "Authentication is temporarily unavailable. Please try again shortly.",
      },
    };
  }
}

export async function GET(request: Request, context: { params: Promise<{ siteId: string }> }) {
  const requestId = crypto.randomUUID();
  const auth = await getAuthenticatedUser();
  if (auth.failure) {
    return privateJson({ code: auth.failure.code, error: auth.failure.message }, requestId, auth.failure.status);
  }

  const { siteId } = await context.params;
  const params = new URL(request.url).searchParams;
  const rawLimit = params.get("limit");
  const limit = rawLimit === null ? 25 : Number(rawLimit);
  const rawBefore = params.get("beforeVersion");
  const beforeVersion = rawBefore === null ? undefined : Number(rawBefore);
  if ((rawLimit !== null && (!/^\d+$/.test(rawLimit) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100)) ||
      (rawBefore !== null && (!/^\d+$/.test(rawBefore) || !Number.isSafeInteger(beforeVersion) || (beforeVersion ?? 0) < 1))) {
    return privateJson({
      code: "INVALID_HISTORY_CURSOR",
      error: "The publication history cursor or page size is invalid.",
    }, requestId, 400);
  }

  try {
    const history = beforeVersion === undefined
      ? await listSitePublications(auth.user!.id, siteId, limit)
      : await listSitePublications(auth.user!.id, siteId, limit, beforeVersion);
    if (!history) {
      return privateJson({ code: "SITE_UNAVAILABLE", error: "This website is unavailable." }, requestId, 404);
    }
    const nextBeforeVersion = history.length === limit
      ? history[history.length - 1]?.publication_version ?? null
      : null;
    return privateJson({ publications: history, nextBeforeVersion }, requestId);
  } catch {
    console.error("[publication-history] load failed", { requestId, siteId });
    return privateJson({
      code: "PUBLICATION_HISTORY_UNAVAILABLE",
      error: "Publication history could not be loaded. Contact support with this reference if the problem continues.",
      supportReference: requestId,
    }, requestId, 503);
  }
}

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }) {
  const requestId = crypto.randomUUID();
  if (!isSameOriginRequest(request)) {
    return privateJson({ code: "ORIGIN_NOT_ALLOWED", error: "This request origin is not allowed." }, requestId, 403);
  }

  const auth = await getAuthenticatedUser();
  if (auth.failure) {
    return privateJson({ code: auth.failure.code, error: auth.failure.message }, requestId, auth.failure.status);
  }

  const contentType = request.headers.get("content-type")?.trim() ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return privateJson({ code: "JSON_REQUIRED", error: "A JSON publication payload is required." }, requestId, 415);
  }

  const boundedBody = await readBoundedRequestText(request, MAX_PUBLICATION_REQUEST_BYTES);
  if (!boundedBody.ok) {
    if (boundedBody.status === 413) {
      return privateJson({
        code: "PUBLICATION_REQUEST_TOO_LARGE",
        error: "The publication request exceeds the 4 KB limit.",
      }, requestId, 413);
    }
    if (boundedBody.status === 408) {
      return privateJson({
        code: "REQUEST_BODY_TIMEOUT",
        error: "The publication request took too long to upload. Retry after checking publication history.",
      }, requestId, 408);
    }
    return privateJson({
      code: "INVALID_REQUEST_BODY",
      error: "A valid JSON publication payload is required.",
    }, requestId, 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(boundedBody.text);
  } catch {
    return privateJson({ code: "INVALID_JSON", error: "A valid JSON publication payload is required." }, requestId, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return privateJson({ code: "INVALID_PUBLICATION_PAYLOAD", error: "The publication payload is invalid." }, requestId, 400);
  }
  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).some((key) => !["expectedDraftRevision", "expectedPublicationVersion"].includes(key)) ||
      !Number.isSafeInteger(payload.expectedDraftRevision) || Number(payload.expectedDraftRevision) < 0 ||
      !(payload.expectedPublicationVersion === null ||
        (Number.isSafeInteger(payload.expectedPublicationVersion) && Number(payload.expectedPublicationVersion) >= 0))) {
    return privateJson({ code: "INVALID_PUBLICATION_PAYLOAD", error: "The publication payload is invalid." }, requestId, 400);
  }

  const { siteId } = await context.params;
  try {
    const result = await publishSiteSnapshot({
      userId: auth.user!.id,
      siteId,
      expectedDraftRevision: Number(payload.expectedDraftRevision),
      expectedPublicationVersion: payload.expectedPublicationVersion as number | null,
    });
    if (result.ok) {
      return privateJson({
        ...result,
        publicUrl: "/s/" + encodeURIComponent(siteId),
      }, requestId, 201);
    }
    const status = result.reason === "not-found" ? 404
      : result.reason === "conflict" ? 409
      : result.reason === "entitlement-required" ? 402
      : 422;
    return privateJson({
      ...result,
      code: result.reason === "not-found" ? "SITE_UNAVAILABLE"
        : result.reason === "conflict" ? "PUBLICATION_CONFLICT"
        : result.reason === "entitlement-required" ? "PUBLISH_ENTITLEMENT_REQUIRED"
        : "PUBLICATION_NOT_READY",
    }, requestId, status);
  } catch {
    console.error("[publication-write] result unconfirmed", { requestId, siteId });
    return privateJson({
      code: "PUBLICATION_UNCONFIRMED",
      error: "We couldn't confirm the publication result. Check publication history before retrying. Contact support with this reference if it remains unclear.",
      supportReference: requestId,
    }, requestId, 503);
  }
}
