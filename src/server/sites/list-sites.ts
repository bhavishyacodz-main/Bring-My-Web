import "server-only";

import { createClient } from "@/lib/supabase/server";
import { toSiteSummary, type SiteRecord, type SiteSummary } from "@/features/sites/site-types";

const WORKSPACE_SITE_PAGE_SIZE = 500;

function hasPermanentAccountPublishingOverride(value: unknown): boolean {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object" || Array.isArray(row)) return false;
  const entitlement = row as { entitled?: unknown; expires_at?: unknown };
  return entitlement.entitled === true && entitlement.expires_at === null;
}

export async function listSitesForUser(userId: string): Promise<SiteSummary[]> {
  const supabase = await createClient();
  const records: SiteRecord[] = [];
  let offset = 0;
  let hasPublishedVersionColumn = true;

  while (true) {
    const primary = await supabase
      .from("sites")
      .select("id, public_id, name, slug, template_id, status, updated_at, published_version")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + WORKSPACE_SITE_PAGE_SIZE - 1);

    let data: unknown = primary.data;
    let error = primary.error;
    if (error?.code === "42703" || error?.code === "PGRST204") {
      hasPublishedVersionColumn = false;
      const fallback = await supabase
        .from("sites")
        .select("id, public_id, name, slug, template_id, status, updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + WORKSPACE_SITE_PAGE_SIZE - 1);
      data = fallback.data;
      error = fallback.error;
    }
    if (error) throw new Error("Your websites could not be loaded. Please try again.");
    const page = (data ?? []) as unknown as SiteRecord[];
    records.push(...page);
    if (page.length < WORKSPACE_SITE_PAGE_SIZE) break;
    offset += WORKSPACE_SITE_PAGE_SIZE;
  }

  if (!records.length) return [];
  const { data: requests, error: deletionError } = await supabase
    .from("site_deletion_requests").select("site_id, requested_at, grace_until")
    .eq("owner_id", userId).eq("status", "pending");
  if (deletionError) throw new Error("Your website deletion status could not be loaded. Please try again.");
  const deletionBySite = new Map((requests ?? []).map((request) => [request.site_id, {
    requestedAt: request.requested_at, graceUntil: request.grace_until,
  }]));
  let entitlementBySite: Map<string, boolean> | null = null;
  let accountComplimentaryAccess = false;
  if (hasPublishedVersionColumn) {
    const [entitlementResult, accountEntitlementResult] = await Promise.all([
      supabase
        .from("site_publish_entitlements")
        .select("site_id, starts_at, expires_at")
        .eq("owner_id", userId),
      // This owner-scoped RPC includes permanent account overrides as well as
      // per-site entitlements. A single owned site is enough to detect the
      // account-wide override without querying private override tables directly.
      supabase.rpc("get_my_site_publication_entitlement", { p_site_id: records[0].id }),
    ]);
    if (!entitlementResult.error && Array.isArray(entitlementResult.data)) {
      const now = Date.now();
      const activeSiteIds = new Set(entitlementResult.data
        .filter((item) => Date.parse(item.starts_at) <= now && Date.parse(item.expires_at) > now)
        .map((item) => item.site_id));
      entitlementBySite = new Map(records.map((record) => [record.id, activeSiteIds.has(record.id)]));
    } else if (entitlementResult.error?.code !== "42P01" && entitlementResult.error?.code !== "PGRST205") {
      throw new Error("Your publishing status could not be loaded. Please try again.");
    }

    if (!accountEntitlementResult.error) {
      accountComplimentaryAccess = hasPermanentAccountPublishingOverride(accountEntitlementResult.data);
    } else if (accountEntitlementResult.error.code !== "42883" &&
               accountEntitlementResult.error.code !== "PGRST202") {
      throw new Error("Your account publishing access could not be checked. Please try again.");
    }
  }
  return records.map((record) => {
    const summary = toSiteSummary(hasPublishedVersionColumn ? record : { ...record, published_version: null });
    if (summary.status === "published" && entitlementBySite &&
        !entitlementBySite.get(record.id) && !accountComplimentaryAccess) {
      summary.status = "expired";
    }
    return { ...summary, deletion: deletionBySite.get(record.id) };
  });
}
