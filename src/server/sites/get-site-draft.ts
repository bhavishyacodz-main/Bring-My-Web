import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import type { SiteDocument } from "@/features/templates/template-types";
import { adaptLegacyLaunchDocument } from "./adapt-legacy-launch-document";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getSiteDraftForUser(userId: string, siteId: string) {
  if (!UUID_PATTERN.test(siteId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sites")
    .select("id, public_id, name, slug, template_id, template_version, content_schema_version, draft_content, revision, updated_at")
    .eq("id", siteId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error("This website draft could not be loaded. Please try again.");
  if (!data) return null;

  const template = getTemplatePackage(data.template_id);
  if (!template) return null;

  const document = adaptLegacyLaunchDocument(
    data.draft_content,
    data.template_version,
    Number(data.content_schema_version),
    template,
  );
  if (!document) return null;

  const revision = Number(data.revision);
  if (!Number.isSafeInteger(revision) || revision < 0) return null;

  const validation = validateTemplateDocument(document, template);
  if (!validation.valid) return null;

  return {
    id: data.id,
    publicId: data.public_id,
    name: data.name,
    slug: data.slug,
    templateId: data.template_id,
    revision,
    updatedAt: data.updated_at,
    document,
  };
}
