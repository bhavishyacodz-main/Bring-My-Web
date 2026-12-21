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

  const records = (data ?? []) as unknown as SiteRecord[];
  if (!records.length) return [];
  const { data: requests, error: deletionError } = await supabase
    .from("site_deletion_requests").select("site_id, requested_at, grace_until")
    .eq("owner_id", userId).eq("status", "pending").in("site_id", records.map((site) => site.id));
  if (deletionError) throw new Error("Your website deletion status could not be loaded. Please try again.");
  const deletionBySite = new Map((requests ?? []).map((request) => [request.site_id, {
    requestedAt: request.requested_at, graceUntil: request.grace_until,
  }]));
  return records.map((record) => ({ ...toSiteSummary(record), deletion: deletionBySite.get(record.id) }));
}
