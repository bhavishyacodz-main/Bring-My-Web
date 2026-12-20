import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";

export type CreateSiteDraftResult =
  | { ok: true; siteId: string; name: string; slug: string }
  | { ok: false; reason: "unavailable" | "invalid"; message: string };

function makeSlug(name: string): string {
  const base = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 48).replace(/-+$/g, "") || "website";
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  return base + "-" + suffix;
}

export async function createSiteDraft(input: {
  templateId: string;
  name: string;
}): Promise<CreateSiteDraftResult> {
  const name = input.name.trim();
  if (!name || name.length > 80) {
    return { ok: false, reason: "invalid", message: "Enter a website name between 1 and 80 characters." };
  }

  const template = getTemplatePackage(input.templateId);
  if (!template || template.manifest.publicationStatus !== "published") {
    return { ok: false, reason: "unavailable", message: "This template is not currently available for website creation." };
  }
  const validation = validateTemplateDocument(template.defaultDocument, template);
  if (!validation.valid) {
    throw new Error("The registered template starter document is invalid.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_site_draft", {
    p_name: name,
    p_slug: makeSlug(name),
    p_template_id: template.manifest.id,
    p_template_version: template.manifest.version,
    p_content_schema_version: template.manifest.documentSchemaVersion,
    p_draft_content: template.defaultDocument,
  });

  if (error) {
    if (error.code === "23505") {
      return { ok: false, reason: "unavailable", message: "A website with this generated address already exists. Please try again." };
    }
    throw new Error("The website draft could not be created. Please try again.");
  }
  const created = Array.isArray(data) ? data[0] : null;
  if (!created || typeof created.id !== "string") {
    throw new Error("The website draft could not be confirmed. Please try again.");
  }
  return { ok: true, siteId: created.id, name: created.name, slug: created.slug };
}
