import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import type { SiteDocument } from "@/features/templates/template-types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getSiteDraftForUser(userId: string, siteId: string) {
  if (!UUID_PATTERN.test(siteId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sites")
    .select("id, name, slug, template_id, template_version, content_schema_version, draft_content, revision, updated_at")
    .eq("id", siteId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error("This website draft could not be loaded. Please try again.");
  if (!data) return null;

  const template = getTemplatePackage(data.template_id);
  if (!template || data.template_version !== template.manifest.version ||
      Number(data.content_schema_version) !== template.manifest.documentSchemaVersion) return null;

  const revision = Number(data.revision);
  if (!Number.isSafeInteger(revision) || revision < 0) return null;

  const validation = validateTemplateDocument(data.draft_content, template);
  if (!validation.valid) return null;

  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    templateId: data.template_id,
    revision,
    updatedAt: data.updated_at,
    document: data.draft_content as unknown as SiteDocument,
  };
}
