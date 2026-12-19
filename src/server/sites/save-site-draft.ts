import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import type { SiteDocument } from "@/features/templates/template-types";

export type SaveSiteDraftResult =
  | { ok: true; siteId: string; revision: number; updatedAt: string }
  | { ok: false; reason: "not-found" | "conflict" | "invalid" | "too-large"; currentRevision?: number; message: string };

const MAX_DRAFT_BYTES = 1_000_000;

export async function saveSiteDraft(input: {
  userId: string;
  siteId: string;
  expectedRevision: number;
  document: unknown;
}): Promise<SaveSiteDraftResult> {
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { ok: false, reason: "invalid", message: "The draft revision is invalid." };
  }

  let encoded: string;
  try {
    encoded = JSON.stringify(input.document);
  } catch {
    return { ok: false, reason: "invalid", message: "The draft document must be valid JSON." };
  }
  if (typeof encoded !== "string") {
    return { ok: false, reason: "invalid", message: "The draft document must be valid JSON." };
  }
  if (new TextEncoder().encode(encoded).byteLength > MAX_DRAFT_BYTES) {
    return { ok: false, reason: "too-large", message: "The draft document exceeds the 1 MB save limit." };
  }

  const supabase = await createClient();
  const { data: site, error: readError } = await supabase
    .from("sites")
    .select("id, template_id, template_version, revision")
    .eq("id", input.siteId)
    .eq("user_id", input.userId)
    .maybeSingle();

  if (readError) throw new Error("The draft could not be loaded. Please try again.");
  if (!site) return { ok: false, reason: "not-found", message: "This draft is unavailable." };

  const template = getTemplatePackage(site.template_id);
  if (!template || site.template_version !== template.manifest.version) {
    return { ok: false, reason: "invalid", message: "This draft's template version is not available for editing." };
  }

  const validation = validateTemplateDocument(input.document, template);
  if (!validation.valid) {
    return { ok: false, reason: "invalid", message: "The draft does not match its registered template schema." };
  }

  const currentRevision = Number(site.revision);
  if (!Number.isSafeInteger(currentRevision) || currentRevision < 0) {
    throw new Error("The stored draft revision is invalid.");
  }
  if (currentRevision !== input.expectedRevision) {
    return { ok: false, reason: "conflict", currentRevision, message: "This draft changed elsewhere. Reload the latest version before saving." };
  }

  const nextRevision = currentRevision + 1;
  const { data: saved, error: saveError } = await supabase
    .from("sites")
    .update({
      draft_content: input.document as SiteDocument,
      revision: nextRevision,
      content_schema_version: template.manifest.documentSchemaVersion,
    })
    .eq("id", input.siteId)
    .eq("user_id", input.userId)
    .eq("revision", input.expectedRevision)
    .select("id, revision, updated_at")
    .maybeSingle();

  if (saveError) throw new Error("The draft could not be saved. Please try again.");
  if (!saved) {
    const { data: latest, error: latestError } = await supabase
      .from("sites")
      .select("revision")
      .eq("id", input.siteId)
      .eq("user_id", input.userId)
      .maybeSingle();
    if (latestError) throw new Error("The draft save could not be confirmed. Please reload.");
    if (!latest) return { ok: false, reason: "not-found", message: "This draft is unavailable." };
    return {
      ok: false,
      reason: "conflict",
      currentRevision: Number(latest.revision),
      message: "This draft changed elsewhere. Reload the latest version before saving.",
    };
  }

  return {
    ok: true,
    siteId: saved.id,
    revision: Number(saved.revision),
    updatedAt: saved.updated_at,
  };
}
