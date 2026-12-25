import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { TemplatePackageManifest } from "@/features/templates/template-types";

type CatalogueIdentity = Pick<TemplatePackageManifest, "id" | "version" | "documentSchemaVersion">;
type AvailabilityRow = { template_id: string; template_version: string; content_schema_version: number; publication_status: string };

export async function listAvailableTemplateVersions(): Promise<readonly AvailabilityRow[] | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("site_template_registry")
      .select("template_id,template_version,content_schema_version,publication_status")
      .eq("publication_status", "published");
    return error || !Array.isArray(data) ? null : data;
  } catch {
    return null;
  }
}

export function canCreateTemplate(identity: CatalogueIdentity, rows: readonly AvailabilityRow[] | null): boolean {
  return rows?.some((row) => row.template_id === identity.id && row.template_version === identity.version &&
    row.content_schema_version === identity.documentSchemaVersion && row.publication_status === "published") ?? false;
}
