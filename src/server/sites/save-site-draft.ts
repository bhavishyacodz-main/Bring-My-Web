import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { MAX_SITE_DRAFT_BYTES, measureSiteDraftBytes } from "@/features/sites/draft-size";

export type SaveSiteDraftResult =
  | { ok: true; siteId: string; revision: number; updatedAt: string }
  | { ok: false; reason: "not-found" | "conflict" | "invalid" | "too-large"; currentRevision?: number; message: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function canonicalJson(value: unknown): string | null {
  try {
    if (Array.isArray(value)) {
      const items = value.map(canonicalJson);
      return items.some((item) => item === null) ? null : "[" + items.join(",") + "]";
    }
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      const entries = Object.keys(record).sort().map((key) => {
        const item = canonicalJson(record[key]);
        return item === null ? null : JSON.stringify(key) + ":" + item;
      });
      return entries.some((item) => item === null) ? null : "{" + entries.join(",") + "}";
    }
    const encoded = JSON.stringify(value);
    return typeof encoded === "string" ? encoded : null;
  } catch {
    return null;
  }
}

async function recoverSavedWrite(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: { userId: string; siteId: string; expectedRevision: number; document: unknown },
): Promise<{ revision: number; updatedAt: string } | null> {
  try {
    const { data, error } = await supabase.from("sites")
      .select("draft_content, revision, updated_at")
      .eq("id", input.siteId)
      .eq("user_id", input.userId)
      .maybeSingle();
    if (error || !data) return null;
    const revision = Number(data.revision);
    if (revision !== input.expectedRevision + 1 ||
        canonicalJson(data.draft_content) !== canonicalJson(input.document) ||
        typeof data.updated_at !== "string") {
      return null;
    }
    return { revision, updatedAt: data.updated_at };
  } catch {
    return null;
  }
}

export async function saveSiteDraft(input: {
  userId: string;
  siteId: string;
  expectedRevision: number;
  document: unknown;
}): Promise<SaveSiteDraftResult> {
  if (!UUID_PATTERN.test(input.siteId)) {
    return { ok: false, reason: "invalid", message: "The website identifier is invalid." };
  }
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { ok: false, reason: "invalid", message: "The draft revision is invalid." };
  }

  const draftBytes = measureSiteDraftBytes(input.document);
  if (draftBytes === null) {
    return { ok: false, reason: "invalid", message: "The draft document must be valid JSON." };
  }
  if (draftBytes > MAX_SITE_DRAFT_BYTES) {
    return { ok: false, reason: "too-large", message: "The draft document exceeds the 1 MB save limit." };
  }

  const supabase = await createClient();
  const { data: site, error: readError } = await supabase
    .from("sites")
    .select("id, template_id, template_version, content_schema_version, revision")
    .eq("id", input.siteId)
    .eq("user_id", input.userId)
    .maybeSingle();

  if (readError) throw new Error("The draft could not be loaded. Please try again.");
  if (!site) return { ok: false, reason: "not-found", message: "This draft is unavailable." };

  const template = getTemplatePackage(site.template_id);
  const storedSchemaVersion = Number(site.content_schema_version);
  if (!template || !Number.isSafeInteger(storedSchemaVersion)) {
    return { ok: false, reason: "invalid", message: "This draft's template or document schema version is not available for editing." };
  }

  const isCurrentVersion =
    site.template_version === template.manifest.version &&
    storedSchemaVersion === template.manifest.documentSchemaVersion;
  const isSupportedLegacyLaunchVersion =
    (site.template_id === "tpl_biostudio_v1" || site.template_id === "tpl_skillbridge_education_v1") &&
    site.template_version === "1.0.0" &&
    storedSchemaVersion === 1 &&
    template.manifest.version === "1.1.1" &&
    template.manifest.documentSchemaVersion === 2;
  if (!isCurrentVersion && !isSupportedLegacyLaunchVersion) {
    return { ok: false, reason: "invalid", message: "This draft uses a template version that cannot be upgraded safely. Your saved draft has not been changed." };
  }

  const validation = validateTemplateDocument(input.document, template);
  if (!validation.valid) {
    return { ok: false, reason: "invalid", message: "The draft does not match its registered template schema." };
  }

  const assetIds = collectSiteAssetIds(input.document);
  if (assetIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    return { ok: false, reason: "invalid", message: "The draft references an image that does not belong to this website or is no longer available." };
  }
  if (assetIds.length) {
    const { data: assets, error: assetError } = await supabase.from("site_assets")
      .select("id").eq("site_id", input.siteId).in("id", assetIds);
    if (assetError) throw new Error("The draft media references could not be verified.");
    if (!assets || assets.length !== assetIds.length) {
      return { ok: false, reason: "invalid", message: "The draft references an image that does not belong to this website or is no longer available." };
    }
  }

  const currentRevision = Number(site.revision);
  if (!Number.isSafeInteger(currentRevision) || currentRevision < 0) {
    throw new Error("The stored draft revision is invalid.");
  }
  if (currentRevision !== input.expectedRevision) {
    const recovered = currentRevision === input.expectedRevision + 1
      ? await recoverSavedWrite(supabase, input)
      : null;
    if (recovered) {
      return { ok: true, siteId: input.siteId, revision: recovered.revision, updatedAt: recovered.updatedAt };
    }
    return { ok: false, reason: "conflict", currentRevision, message: "This draft changed elsewhere. Reload the latest version before saving." };
  }

  const { data, error: saveError } = await supabase.rpc("save_site_draft", {
    p_site_id: input.siteId,
    p_expected_revision: input.expectedRevision,
    p_draft_content: input.document,
    p_content_schema_version: template.manifest.documentSchemaVersion,
  });

  if (saveError?.code === "55000") {
    return {
      ok: false, reason: "conflict",
      message: "This website has a pending deletion request. Cancel it before editing.",
    };
  }
  if (saveError?.code === "22023") {
    return {
      ok: false,
      reason: "invalid",
      message: "The draft no longer matches the published template. Your changes are still in this editor; reload the latest draft before trying again.",
    };
  }
  if (saveError) {
    if (saveError.code !== "55000" && saveError.code !== "22023") {
      const recovered = await recoverSavedWrite(supabase, input);
      if (recovered) {
        return { ok: true, siteId: input.siteId, revision: recovered.revision, updatedAt: recovered.updatedAt };
      }
    }
    throw new Error("The draft could not be saved. Please try again.");
  }
  const saved = Array.isArray(data) ? data[0] : null;
  if (!saved) {
    const recovered = await recoverSavedWrite(supabase, input);
    if (recovered) {
      return { ok: true, siteId: input.siteId, revision: recovered.revision, updatedAt: recovered.updatedAt };
    }
    const { data: latest, error: latestError } = await supabase
      .from("sites")
      .select("revision")
      .eq("id", input.siteId)
      .eq("user_id", input.userId)
      .maybeSingle();
    if (latestError) throw new Error("The draft save could not be confirmed. Please reload.");
    if (!latest) return { ok: false, reason: "not-found", message: "This draft is unavailable." };
    const latestRevision = Number(latest.revision);
    if (!Number.isSafeInteger(latestRevision) || latestRevision < 0) {
      throw new Error("The stored draft revision is invalid.");
    }
    return {
      ok: false,
      reason: "conflict",
      currentRevision: latestRevision,
      message: "This draft changed elsewhere. Reload the latest version before saving.",
    };
  }

  const savedRevision = Number(saved.revision);
  if (saved.id !== input.siteId || !Number.isSafeInteger(savedRevision) ||
      savedRevision !== input.expectedRevision + 1 || typeof saved.updated_at !== "string") {
    throw new Error("The saved draft revision could not be confirmed.");
  }

  return {
    ok: true,
    siteId: saved.id,
    revision: savedRevision,
    updatedAt: saved.updated_at,
  };
}
