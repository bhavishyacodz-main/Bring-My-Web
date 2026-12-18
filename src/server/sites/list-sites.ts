import "server-only";

import { createClient } from "@/lib/supabase/server";
import { toSiteSummary, type SiteRecord, type SiteSummary } from "@/features/sites/site-types";

const MAX_WORKSPACE_SITES = 50;

export async function listSitesForUser(userId: string): Promise<SiteSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sites")
    .select("id, name, slug, template_id, status, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(MAX_WORKSPACE_SITES);

  if (error) {
    // Do not expose database/provider details in a rendered workspace response.
    throw new Error("Your websites could not be loaded. Please try again.");
  }

  return ((data ?? []) as unknown as SiteRecord[]).map(toSiteSummary);
}
