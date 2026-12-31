import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getSiteDraftForUser } from "./get-site-draft";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { parsePackage } from "@/features/designs/package";
import { missingLayoutField } from "@/features/designs/layout";
import { designFor } from "@/features/templates/instant/model";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_HISTORY_LIMIT = 100;

export type SitePublicationSummary = {
  site_id: string;
  publication_version: number;
  source_draft_revision: number;
  template_id: string;
  template_version: string;
  content_schema_version: number;
  snapshot_checksum: string;
  action: "publish" | "rollback";
  based_on_publication_version: number | null;
  created_by: string;
  created_at: string;
};

export type SitePublicationWriteResult =
  | { ok: true; publication: Pick<SitePublicationSummary, "site_id" | "publication_version" | "source_draft_revision" | "snapshot_checksum" | "created_at"> }
  | { ok: false; reason: "not-found" | "conflict" | "invalid" | "entitlement-required"; message: string; currentRevision?: number; currentPublicationVersion?: number | null };

function safeVersion(value: unknown, allowNull = false): value is number | null {
  return (allowNull && value === null) || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

function mapWriteResult(data: unknown, expectedSiteId: string, expectedVersion: number): SitePublicationWriteResult {
  const row = Array.isArray(data) ? data[0] : null;
  if (!row || typeof row !== "object") throw new Error("The publication write could not be confirmed.");
  const value = row as Record<string, unknown>;
  const version = Number(value.publication_version);
  const revision = Number(value.source_draft_revision);
  if (value.site_id !== expectedSiteId || !Number.isSafeInteger(version) ||
      version !== expectedVersion || !Number.isSafeInteger(revision) || revision < 0 ||
      typeof value.snapshot_checksum !== "string" || !/^[0-9a-f]{32}$/.test(value.snapshot_checksum) ||
      typeof value.created_at !== "string") {
    throw new Error("The publication write could not be confirmed.");
  }
  return {
    ok: true,
    publication: {
      site_id: expectedSiteId,
      publication_version: version,
      source_draft_revision: revision,
      snapshot_checksum: value.snapshot_checksum,
      created_at: value.created_at,
    },
  };
}

async function recoverCommittedPublication(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: { userId: string; siteId: string; expectedDraftRevision: number; expectedPublicationVersion: number | null },
  templateId: string,
): Promise<SitePublicationWriteResult | null> {
  try {
    const { data: site, error: siteError } = await supabase.from("sites")
      .select("published_version")
      .eq("id", input.siteId)
      .eq("user_id", input.userId)
      .maybeSingle();
    const currentVersion = Number(site?.published_version);
    if (siteError || !site || !Number.isSafeInteger(currentVersion) || currentVersion < 1) return null;

    const { data, error } = await supabase.from("site_publications")
      .select("site_id, publication_version, source_draft_revision, snapshot_checksum, created_at, created_by, template_id")
      .eq("site_id", input.siteId)
      .eq("publication_version", currentVersion)
      .maybeSingle();
    if (error || !data || data.created_by !== input.userId ||
        data.template_id !== templateId ||
        Number(data.source_draft_revision) !== input.expectedDraftRevision) {
      return null;
    }
    return mapWriteResult([data], input.siteId, currentVersion);
  } catch {
    return null;
  }
}

export async function publishSiteSnapshot(input: {
  userId: string;
  siteId: string;
  expectedDraftRevision: number;
  expectedPublicationVersion: number | null;
}): Promise<SitePublicationWriteResult> {
  if (!UUID_PATTERN.test(input.siteId) || !safeVersion(input.expectedDraftRevision) ||
      !safeVersion(input.expectedPublicationVersion, true)) {
    return { ok: false, reason: "invalid", message: "The publication version or draft revision is invalid." };
  }

  const draft = await getSiteDraftForUser(input.userId, input.siteId);
  if (!draft) return { ok: false, reason: "not-found", message: "This website draft is unavailable." };
  if (draft.revision !== input.expectedDraftRevision) {
    return {
      ok: false, reason: "conflict",
      currentRevision: draft.revision,
      message: "The draft changed. Reload it before publishing.",
    };
  }

  // SDK-defined required text is checked again before the publication RPC.
  if (draft.document.metadata?.studio !== undefined) {
    try {
      const spec = parsePackage(draft.document.metadata.studio);
      if (designFor(spec.base)?.id !== draft.templateId) throw Error("Template mismatch");
      const issue = spec.layout ? missingLayoutField(spec.layout) : "";
      if (issue) return { ok: false, reason: "invalid", message: issue };
    } catch {
      return { ok: false, reason: "invalid", message: "The custom template could not be validated." };
    }
  }

  let assetIds: string[];
  try {
    assetIds = collectSiteAssetIds(draft.document);
  } catch {
    return { ok: false, reason: "invalid", message: "The draft media references could not be verified." };
  }
  if (assetIds.some((id) => !UUID_PATTERN.test(id))) {
    return { ok: false, reason: "invalid", message: "The draft contains an invalid media reference." };
  }

  if (assetIds.length) {
    const supabase = await createClient();
    const { data, error } = await supabase.from("site_assets")
      .select("id").eq("site_id", input.siteId).eq("owner_id", input.userId).in("id", assetIds);
    if (error) throw new Error("The draft media references could not be verified.");
    if (!Array.isArray(data) || data.length !== assetIds.length) {
      return { ok: false, reason: "invalid", message: "The draft references media that is unavailable to this website." };
    }
  }

  const supabase = await createClient();
  let data: unknown;
  let error: { code: string; message: string } | null = null;
  try {
    const result = await supabase.rpc("publish_site_snapshot", {
      p_site_id: input.siteId,
      p_expected_draft_revision: input.expectedDraftRevision,
      p_expected_publication_version: input.expectedPublicationVersion,
    });
    data = result.data;
    error = result.error;
  } catch {
    const recovered = await recoverCommittedPublication(supabase, input, draft.templateId);
    if (recovered) return recovered;
    throw new Error("The publication result could not be confirmed. Check publication history before retrying.");
  }
  if (error) {
    if (error.code === "40001" || !error.code) {
      const recovered = await recoverCommittedPublication(supabase, input, draft.templateId);
      if (recovered) return recovered;
    }
    if (error.code === "P0001" && error.message === "PUBLISH_ENTITLEMENT_REQUIRED") {
      return { ok: false, reason: "entitlement-required", message: "Your publishing access has expired. Your website and data are safe. Continue with a paid plan to make this website public again." };
    }
    if (error.code === "P0001" && error.message === "TEMPLATE_TRIAL_ALREADY_USED") {
      return { ok: false, reason: "entitlement-required", message: "Your free trial for this template has already been used. Continue with a paid plan to publish this website." };
    }
    if (error.code === "P0001" && error.message === "TEMPLATE_FIRST_PUBLICATION_ALREADY_EXISTS") {
      return { ok: false, reason: "entitlement-required", message: "This template was previously published without activating a free trial. Continue with a paid plan to publish this website." };
    }
    if (error.code === "P0001" && error.message === "TEMPLATE_UNAVAILABLE") {
      return { ok: false, reason: "invalid", message: "This template is no longer available for publishing." };
    }
    if (error.code === "55000") {
      return { ok: false, reason: "conflict", message: "This website has a pending deletion request. Cancel it before publishing." };
    }
    if (error.code === "40001") {
      return { ok: false, reason: "conflict", message: "The draft or publication changed. Reload the latest version." };
    }
    if (error.code === "P0002") return { ok: false, reason: "not-found", message: "This website is unavailable." };
    if (error.code === "22023") return { ok: false, reason: "invalid", message: "The draft is not ready to publish." };
    throw new Error("The publication snapshot could not be created.");
  }
  return mapWriteResult(data, input.siteId, (input.expectedPublicationVersion ?? 0) + 1);
}

export async function listSitePublications(
  userId: string,
  siteId: string,
  limit = 25,
  beforeVersion?: number,
): Promise<SitePublicationSummary[] | null> {
  if (!UUID_PATTERN.test(siteId) || !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_HISTORY_LIMIT ||
      (beforeVersion !== undefined && (!Number.isSafeInteger(beforeVersion) || beforeVersion < 1))) {
    return null;
  }
  const supabase = await createClient();
  const { data: site, error: siteError } = await supabase.from("sites")
    .select("id").eq("id", siteId).eq("user_id", userId).maybeSingle();
  if (siteError) throw new Error("Publication history could not be loaded.");
  if (!site) return null;

  let historyQuery = supabase.from("site_publications")
    .select("site_id, publication_version, source_draft_revision, template_id, template_version, content_schema_version, snapshot_checksum, action, based_on_publication_version, created_by, created_at")
    .eq("site_id", siteId);
  if (beforeVersion !== undefined) historyQuery = historyQuery.lt("publication_version", beforeVersion);
  const { data, error } = await historyQuery
    .order("publication_version", { ascending: false })
    .limit(limit);
  if (error) throw new Error("Publication history could not be loaded.");
  return (data || []).map((row) => ({
    ...row,
    publication_version: Number(row.publication_version),
    source_draft_revision: Number(row.source_draft_revision),
    content_schema_version: Number(row.content_schema_version),
    based_on_publication_version: row.based_on_publication_version === null ? null : Number(row.based_on_publication_version),
  })) as SitePublicationSummary[];
}

export async function rollbackSitePublication(input: {
  userId: string;
  siteId: string;
  targetPublicationVersion: number;
  expectedPublicationVersion: number | null;
}): Promise<SitePublicationWriteResult> {
  if (!UUID_PATTERN.test(input.siteId) || !Number.isSafeInteger(input.targetPublicationVersion) ||
      input.targetPublicationVersion < 1 || !safeVersion(input.expectedPublicationVersion, true)) {
    return { ok: false, reason: "invalid", message: "The rollback version is invalid." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rollback_site_publication", {
    p_site_id: input.siteId,
    p_target_publication_version: input.targetPublicationVersion,
    p_expected_publication_version: input.expectedPublicationVersion,
  });
  if (error) {
    if (error.code === "P0001" && error.message === "PUBLISH_ENTITLEMENT_REQUIRED") {
      return { ok: false, reason: "entitlement-required", message: "Your publishing access has expired. Renew it before restoring a publication." };
    }
    if (error.code === "55000") return { ok: false, reason: "conflict", message: "This website has a pending deletion request. Cancel it before rolling back." };
    if (error.code === "40001") return { ok: false, reason: "conflict", message: "The current publication changed. Reload history before rolling back." };
    if (error.code === "P0002") return { ok: false, reason: "not-found", message: "The website or target publication is unavailable." };
    if (error.code === "22023") return { ok: false, reason: "invalid", message: "The selected publication cannot be restored." };
    throw new Error("The rollback publication could not be created.");
  }
  return mapWriteResult(data, input.siteId, (input.expectedPublicationVersion ?? 0) + 1);
}
