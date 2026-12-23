import "server-only";

import { createClient } from "@/lib/supabase/server";
import { toSiteSummary, type SiteRecord, type SiteSummary } from "@/features/sites/site-types";

const WORKSPACE_SITE_PAGE_SIZE = 500;

function readAccountPublishingOverride(value: unknown): { entitled: boolean; expiresAt: string | null } {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object" || Array.isArray(row)) return { entitled: false, expiresAt: null };
  const entitlement = row as { entitled?: unknown; expires_at?: unknown };
  // The caller prefers a site without active site-level access. If every
  // site is active, it probes the one expiring first and compares this expiry
  // with the site entitlement to detect a permanent or later account override.
  return {
    entitled: entitlement.entitled === true,
    expiresAt: typeof entitlement.expires_at === "string" ? entitlement.expires_at : null,
  };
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
  const activeExpiryBySite = new Map<string, string>();
  const latestExpiryBySite = new Map<string, string>();
  const upcomingPlansBySite = new Map<string, Array<{ startsAt: string; expiresAt: string; durationDays: number | null; amountInr: number | null }>>();
  const activeSourceBySite = new Map<string, string>();
  let accountComplimentaryAccess = false;
  if (hasPublishedVersionColumn) {
    const { data: entitlements, error: entitlementError } = await supabase
      .from("site_publish_entitlements")
      .select("site_id, source, starts_at, expires_at, plan_duration_days, price_paid_inr")
      .eq("owner_id", userId);
    if (!entitlementError && Array.isArray(entitlements)) {
      const now = Date.now();
      const activeSiteIds = new Set<string>();
      for (const item of entitlements) {
        const startsAt = Date.parse(item.starts_at);
        const expiresAt = Date.parse(item.expires_at);
        if (Number.isFinite(expiresAt)) {
          const latest = latestExpiryBySite.get(item.site_id);
          if (!latest || expiresAt > Date.parse(latest)) {
            latestExpiryBySite.set(item.site_id, item.expires_at);
          }
        }
        if (Number.isFinite(startsAt) && Number.isFinite(expiresAt) && startsAt > now && expiresAt > now) {
          const plans = upcomingPlansBySite.get(item.site_id) ?? [];
          plans.push({
            startsAt: item.starts_at,
            expiresAt: item.expires_at,
            durationDays: Number.isInteger(item.plan_duration_days) && item.plan_duration_days > 0 ? item.plan_duration_days : null,
            amountInr: item.price_paid_inr !== null && item.price_paid_inr !== undefined && Number.isFinite(Number(item.price_paid_inr)) ? Number(item.price_paid_inr) : null,
          });
          upcomingPlansBySite.set(item.site_id, plans);
        }
        if (Number.isFinite(startsAt) && Number.isFinite(expiresAt) && startsAt <= now && expiresAt > now) {
          activeSiteIds.add(item.site_id);
          const previousActive = activeExpiryBySite.get(item.site_id);
          if (!previousActive || expiresAt > Date.parse(previousActive)) activeSourceBySite.set(item.site_id, item.source);
          const previous = activeExpiryBySite.get(item.site_id);
          if (!previous || expiresAt > Date.parse(previous)) activeExpiryBySite.set(item.site_id, item.expires_at);
        }
      }
      entitlementBySite = new Map(records.map((record) => [record.id, activeSiteIds.has(record.id)]));

      const inactiveProbe = records.find((record) => !activeSiteIds.has(record.id));
      const earliestActiveProbe = records
        .filter((record) => activeSiteIds.has(record.id))
        .sort((left, right) =>
          Date.parse(activeExpiryBySite.get(left.id) ?? "") - Date.parse(activeExpiryBySite.get(right.id) ?? "")
        )[0];
      const overrideProbe = inactiveProbe ?? earliestActiveProbe;
      if (overrideProbe) {
        const { data: accountEntitlement, error: accountEntitlementError } = await supabase.rpc(
          "get_my_site_publication_entitlement",
          { p_site_id: overrideProbe.id },
        );
        if (!accountEntitlementError) {
          const override = readAccountPublishingOverride(accountEntitlement);
          const probeHasSiteAccess = activeSiteIds.has(overrideProbe.id);
          const probeSiteExpiry = activeExpiryBySite.get(overrideProbe.id);
          const overrideExpiry = override.expiresAt ? Date.parse(override.expiresAt) : Number.NaN;
          // When every site has an active entitlement, probe the one expiring
          // first. An account override only changes the countdown if it extends
          // access beyond that site's own entitlement (or is permanent).
          const accountOverrideApplies = override.entitled && (
            !probeHasSiteAccess ||
            !override.expiresAt ||
            (Number.isFinite(overrideExpiry) && probeSiteExpiry !== undefined &&
              overrideExpiry > Date.parse(probeSiteExpiry))
          );
          accountComplimentaryAccess = accountOverrideApplies;
          if (accountOverrideApplies) {
            for (const record of records) activeSourceBySite.set(record.id, "complimentary_override");
            if (!override.expiresAt) {
              // A permanent account override has no expiry date to display.
              activeExpiryBySite.clear();
              latestExpiryBySite.clear();
              upcomingPlansBySite.clear();
            } else if (Number.isFinite(overrideExpiry) && overrideExpiry > Date.now()) {
              for (const record of records) {
                const currentExpiry = activeExpiryBySite.get(record.id);
                if (!currentExpiry || overrideExpiry > Date.parse(currentExpiry)) {
                  activeExpiryBySite.set(record.id, override.expiresAt);
                }
              }
            }
          }
        } else if (accountEntitlementError.code !== "42883" &&
                   accountEntitlementError.code !== "PGRST202") {
          throw new Error("Your account publishing access could not be checked. Please try again.");
        }
      }
    } else if (entitlementError?.code !== "42P01" && entitlementError?.code !== "PGRST205") {
      throw new Error("Your publishing status could not be loaded. Please try again.");
    }
  }
  const trialByTemplate = new Map<string, { activated_at: string; expires_at: string }>();
  const firstPublicationByTemplate = new Map<string, string>();
  const serverNow = new Date().toISOString();
  let trialStatusAvailable = hasPublishedVersionColumn;
  if (hasPublishedVersionColumn) {
    const { data: trials, error: trialError } = await supabase
      .from("site_template_trial_redemptions")
      .select("template_id, activated_at, expires_at")
      .eq("owner_id", userId);
    if (!trialError && Array.isArray(trials)) {
      for (const trial of trials) {
        if (typeof trial.template_id === "string" && typeof trial.activated_at === "string" &&
            typeof trial.expires_at === "string") {
          trialByTemplate.set(trial.template_id, { activated_at: trial.activated_at, expires_at: trial.expires_at });
        }
      }
    } else if (trialError?.code === "42P01" || trialError?.code === "PGRST205") {
      trialStatusAvailable = false;
    } else {
      throw new Error("Your free-trial status could not be loaded. Please try again.");
    }
    const { data: firstPublications, error: firstPublicationError } = await supabase
      .from("site_template_first_publications")
      .select("template_id,entitlement_source")
      .eq("owner_id", userId);
    if (!firstPublicationError && Array.isArray(firstPublications)) {
      for (const firstPublication of firstPublications) {
        if (typeof firstPublication.template_id === "string" &&
            typeof firstPublication.entitlement_source === "string") {
          firstPublicationByTemplate.set(firstPublication.template_id, firstPublication.entitlement_source);
        }
      }
    } else if (firstPublicationError?.code === "42P01" || firstPublicationError?.code === "PGRST205") {
      trialStatusAvailable = false;
    } else {
      throw new Error("Your publishing history could not be loaded. Please try again.");
    }
  }
  return records.map((record) => {
    const summary = toSiteSummary(hasPublishedVersionColumn ? record : { ...record, published_version: null });
    if (summary.status === "published" && entitlementBySite &&
        !entitlementBySite.get(record.id) && !accountComplimentaryAccess) {
      summary.status = "expired";
    }
    const activeExpiry = activeExpiryBySite.get(record.id);
    const latestExpiry = latestExpiryBySite.get(record.id);
    const activeExpiryTimestamp = activeExpiry ? Date.parse(activeExpiry) : Number.NaN;
    const latestExpiryTimestamp = latestExpiry ? Date.parse(latestExpiry) : Number.NaN;
    const publishingExpiresAt = activeExpiry
      ? (Number.isFinite(latestExpiryTimestamp) && latestExpiryTimestamp > activeExpiryTimestamp ? latestExpiry : activeExpiry)
      : Number.isFinite(latestExpiryTimestamp) ? latestExpiry : undefined;
    const currentExpiryTimestamp = activeExpiry ? Date.parse(activeExpiry) : Number.NaN;
    const totalExpiryTimestamp = publishingExpiresAt ? Date.parse(publishingExpiresAt) : Number.NaN;
    const currentPublishingDaysRemaining = Number.isFinite(currentExpiryTimestamp)
      ? Math.max(0, Math.ceil((currentExpiryTimestamp - Date.now()) / 86_400_000))
      : undefined;
    const publishingDaysRemaining = Number.isFinite(totalExpiryTimestamp) && totalExpiryTimestamp > Date.now()
      ? Math.max(0, Math.ceil((totalExpiryTimestamp - Date.now()) / 86_400_000))
      : undefined;
    const upcomingPublishingPlans = (upcomingPlansBySite.get(record.id) ?? [])
      .sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt));
    return {
      ...summary,
      // The expiry map contains the latest active site or time-limited account
      // entitlement. Permanent account overrides intentionally have no countdown.
      currentPublishingExpiresAt: activeExpiry,
      currentPublishingDaysRemaining,
      publishingExpiresAt,
      publishingDaysRemaining,
      upcomingPublishingPlans,
      publishingEntitlementSource: activeSourceBySite.get(record.id),
      trialStartedAt: trialByTemplate.get(record.template_id)?.activated_at,
      trialExpiresAt: trialByTemplate.get(record.template_id)?.expires_at,
      trialUsed: trialByTemplate.has(record.template_id),
      firstPublicationSource: firstPublicationByTemplate.get(record.template_id),
      trialStatusAvailable,
      serverNow,
      deletion: deletionBySite.get(record.id),
    };
  });
}
