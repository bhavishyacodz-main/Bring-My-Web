import "server-only";

import { createClient } from "@/lib/supabase/server";
import { toSiteSummary, type SiteRecord, type SiteSummary } from "@/features/sites/site-types";
import { getContinuousEntitlementExpiry } from "./entitlement-coverage";

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}


function readAccountPublishingOverride(value: unknown): {
  entitled: boolean;
  expiresAt: string | null;
  source: string | null;
} {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    return { entitled: false, expiresAt: null, source: null };
  }
  const entitlement = row as { entitled?: unknown; expires_at?: unknown; entitlement_source?: unknown };
  const hasExpiry = Object.prototype.hasOwnProperty.call(entitlement, "expires_at");
  const expiryIsPermanent = entitlement.expires_at === null;
  const expiryIsValidFinite = typeof entitlement.expires_at === "string" && Number.isFinite(Date.parse(entitlement.expires_at));
  if (!hasExpiry || (!expiryIsPermanent && !expiryIsValidFinite)) {
    return { entitled: false, expiresAt: null, source: null };
  }
  return {
    entitled: entitlement.entitled === true,
    expiresAt: expiryIsValidFinite ? entitlement.expires_at as string : null,
    source: typeof entitlement.entitlement_source === "string" ? entitlement.entitlement_source : null,
  };
}

export async function listSitesForUser(_userId: string): Promise<SiteSummary[]> {
  if (!_userId.trim()) throw new Error("Authentication is required to load websites.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_sites_overview");
  if (error) throw new Error("Your websites could not be loaded. Please try again.");
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Your website overview returned an invalid response.");
  }

  const overview = data as {
    sites?: SiteRecord[];
    deletion_requests?: Array<{ site_id: string; requested_at: string; grace_until: string }>;
    entitlements?: Array<{
      site_id: string; source: string; starts_at: string; expires_at: string;
      plan_duration_days: number | null; price_paid_inr: number | null;
    }>;
    trials?: Array<{ template_id: string; activated_at: string; expires_at: string }>;
    first_publications?: Array<{ template_id: string; entitlement_source: string }>;
    account_entitlement?: unknown;
    unread_counts?: unknown;
    server_now?: string;
  };
  const validSites = Array.isArray(overview.sites) && overview.sites.every((site) =>
    isObject(site) && typeof site.id === "string" && typeof site.public_id === "string" &&
    typeof site.name === "string" && typeof site.slug === "string" &&
    typeof site.template_id === "string" && typeof site.status === "string" &&
    isTimestamp(site.updated_at) &&
    (site.published_version === null || site.published_version === undefined ||
      (typeof site.published_version === "number" && Number.isSafeInteger(site.published_version) && site.published_version > 0))
  );
  const validDeletions = Array.isArray(overview.deletion_requests) && overview.deletion_requests.every((item) =>
    isObject(item) && typeof item.site_id === "string" && isTimestamp(item.requested_at) &&
    isTimestamp(item.grace_until) && Date.parse(item.grace_until) > Date.parse(item.requested_at)
  );
  const validEntitlements = Array.isArray(overview.entitlements) && overview.entitlements.every((item) =>
    isObject(item) && typeof item.site_id === "string" && typeof item.source === "string" &&
    isTimestamp(item.starts_at) && isTimestamp(item.expires_at) &&
    Date.parse(item.expires_at) > Date.parse(item.starts_at) &&
    (item.plan_duration_days === null || item.plan_duration_days === undefined ||
      (typeof item.plan_duration_days === "number" && Number.isInteger(item.plan_duration_days) && item.plan_duration_days > 0)) &&
    (item.price_paid_inr === null || item.price_paid_inr === undefined ||
      (Number.isFinite(Number(item.price_paid_inr)) && Number(item.price_paid_inr) >= 0))
  );
  const validTrials = Array.isArray(overview.trials) && overview.trials.every((item) =>
    isObject(item) && typeof item.template_id === "string" && isTimestamp(item.activated_at) &&
    isTimestamp(item.expires_at) && Date.parse(item.expires_at) > Date.parse(item.activated_at)
  );
  const validFirstPublications = Array.isArray(overview.first_publications) && overview.first_publications.every((item) =>
    isObject(item) && typeof item.template_id === "string" && typeof item.entitlement_source === "string"
  );
  if (!validSites || !validDeletions || !validEntitlements || !validTrials || !validFirstPublications) {
    throw new Error("Your website overview is incomplete. Please retry.");
  }

  const records = overview.sites as SiteRecord[];
  const deletionRequests = overview.deletion_requests as NonNullable<typeof overview.deletion_requests>;
  const entitlements = overview.entitlements as NonNullable<typeof overview.entitlements>;
  const trials = overview.trials as NonNullable<typeof overview.trials>;
  const firstPublications = overview.first_publications as NonNullable<typeof overview.first_publications>;
  const siteIds = new Set(records.map(record => record.id));
  const unreadCountBySite = new Map<string, number>();
  if (Array.isArray(overview.unread_counts)) {
    for (const item of overview.unread_counts) {
      if (!isObject(item) || typeof item.site_id !== "string" || !siteIds.has(item.site_id) ||
          typeof item.count !== "number" || !Number.isSafeInteger(item.count) || item.count < 0 ||
          unreadCountBySite.has(item.site_id)) {
        console.error("[my-sites] unread enquiry counts were incomplete; showing their status as unavailable.");
        unreadCountBySite.clear();
        break;
      }
      unreadCountBySite.set(item.site_id, item.count);
    }
  } else if (overview.unread_counts !== undefined) {
    console.error("[my-sites] unread enquiry counts were malformed; showing their status as unavailable.");
  }
  if (new Set(records.map(record => record.id)).size !== records.length ||
      deletionRequests.some(item => !siteIds.has(item.site_id)) ||
      entitlements.some(item => !siteIds.has(item.site_id))) {
    throw new Error("Your website overview contains inconsistent website records. Please retry.");
  }
  if (!records.length) return [];
  const serverNowAvailable = typeof overview.server_now === "string" && Number.isFinite(Date.parse(overview.server_now));
  if (!serverNowAvailable) {
    console.error("[my-sites] overview did not provide a valid server timestamp; time-sensitive access details are unverified.");
  }
  const serverNow = serverNowAvailable ? overview.server_now as string : new Date().toISOString();
  const now = serverNowAvailable ? Date.parse(serverNow) : Number.NaN;
  const deletionBySite = new Map(deletionRequests.map((request) => [request.site_id, {
    requestedAt: request.requested_at, graceUntil: request.grace_until,
  }]));
  const activeSiteIds = new Set<string>();
  const activeExpiryBySite = new Map<string, string>();
  const activeStartsAtBySite = new Map<string, string>();
  const latestExpiryBySite = new Map<string, string>();
  const upcomingPlansBySite = new Map<string, Array<{
    startsAt: string; expiresAt: string; durationDays: number | null; amountInr: number | null;
  }>>();
  const activeSourceBySite = new Map<string, string>();
  const entitlementPeriodsBySite = new Map<string, Array<{ startsAt: string; expiresAt: string }>>();
  const continuousExpiryBySite = new Map<string, string>();
  const paidEntitlementSiteIds = new Set<string>();

  for (const item of entitlements) {
    if (item.source === "payment") paidEntitlementSiteIds.add(item.site_id);
    const periods = entitlementPeriodsBySite.get(item.site_id) ?? [];
    periods.push({ startsAt: item.starts_at, expiresAt: item.expires_at });
    entitlementPeriodsBySite.set(item.site_id, periods);
    const startsAt = Date.parse(item.starts_at);
    const expiresAt = Date.parse(item.expires_at);
    if (Number.isFinite(expiresAt)) {
      const latest = latestExpiryBySite.get(item.site_id);
      if (!latest || expiresAt > Date.parse(latest)) latestExpiryBySite.set(item.site_id, item.expires_at);
    }
    if (Number.isFinite(startsAt) && Number.isFinite(expiresAt) && startsAt > now && expiresAt > now) {
      const plans = upcomingPlansBySite.get(item.site_id) ?? [];
      plans.push({
        startsAt: item.starts_at,
        expiresAt: item.expires_at,
        durationDays: typeof item.plan_duration_days === "number" && Number.isInteger(item.plan_duration_days) && item.plan_duration_days > 0 ? item.plan_duration_days : null,
        amountInr: item.price_paid_inr !== null && item.price_paid_inr !== undefined && Number.isFinite(Number(item.price_paid_inr))
          ? Number(item.price_paid_inr)
          : null,
      });
      upcomingPlansBySite.set(item.site_id, plans);
    }
    if (Number.isFinite(startsAt) && Number.isFinite(expiresAt) && startsAt <= now && expiresAt > now) {
      activeSiteIds.add(item.site_id);
      const previous = activeExpiryBySite.get(item.site_id);
      if (!previous || expiresAt > Date.parse(previous)) {
        activeSourceBySite.set(item.site_id, item.source);
        activeStartsAtBySite.set(item.site_id, item.starts_at);
        activeExpiryBySite.set(item.site_id, item.expires_at);
      }
    }
  }

  for (const [siteId, periods] of entitlementPeriodsBySite) {
    const expiry = getContinuousEntitlementExpiry(periods, now);
    if (expiry !== null) continuousExpiryBySite.set(siteId, new Date(expiry).toISOString());
  }

  const entitlementBySite = new Map(records.map((record) => [record.id, activeSiteIds.has(record.id)]));
  let accountComplimentaryAccess = false;
  let accountComplimentaryPermanent = false;
  let accountOverrideExpiry: string | undefined;
  const inactiveProbe = records.find((record) => !activeSiteIds.has(record.id));
  const earliestActiveProbe = records
    .filter((record) => activeSiteIds.has(record.id))
    .sort((left, right) =>
      Date.parse(activeExpiryBySite.get(left.id) ?? "") - Date.parse(activeExpiryBySite.get(right.id) ?? "")
    )[0];
  const overrideProbe = inactiveProbe ?? earliestActiveProbe;
  if (overrideProbe) {
    const override = readAccountPublishingOverride(overview.account_entitlement);
    if (override.entitled && override.source === "complimentary_override" && override.expiresAt && Number.isFinite(Date.parse(override.expiresAt))) {
      accountOverrideExpiry = override.expiresAt;
    }
    const probeHasSiteAccess = activeSiteIds.has(overrideProbe.id);
    const probeSiteExpiry = activeExpiryBySite.get(overrideProbe.id);
    const overrideExpiry = override.expiresAt ? Date.parse(override.expiresAt) : Number.NaN;
    const validFiniteOverride = override.expiresAt !== null && Number.isFinite(overrideExpiry) && overrideExpiry > now;
    const validPermanentOverride = override.expiresAt === null;
    const accountOverrideApplies = override.entitled && override.source === "complimentary_override" &&
      (validPermanentOverride || validFiniteOverride) && (
        !probeHasSiteAccess ||
        validPermanentOverride ||
        (probeSiteExpiry !== undefined && overrideExpiry > Date.parse(probeSiteExpiry))
      );
    accountComplimentaryAccess = accountOverrideApplies;
    accountComplimentaryPermanent = accountOverrideApplies && validPermanentOverride;
    if (accountOverrideApplies) {
      for (const record of records) activeSourceBySite.set(record.id, "complimentary_override");
      if (validPermanentOverride) {
        // Preserve paid-plan history and scheduled purchases. The permanent
        // account override itself has no finite expiry.
        activeExpiryBySite.clear();
        activeStartsAtBySite.clear();
        continuousExpiryBySite.clear();
      } else {
        for (const record of records) {
          const currentExpiry = activeExpiryBySite.get(record.id);
          if (!currentExpiry || overrideExpiry > Date.parse(currentExpiry)) {
            activeExpiryBySite.set(record.id, override.expiresAt as string);
            activeStartsAtBySite.set(record.id, serverNow);
          }
          const periods = entitlementPeriodsBySite.get(record.id) ?? [];
          const coveredUntil = getContinuousEntitlementExpiry(
            [...periods, { startsAt: serverNow, expiresAt: override.expiresAt as string }],
            now,
          );
          if (coveredUntil !== null) continuousExpiryBySite.set(record.id, new Date(coveredUntil).toISOString());
        }
      }
    }
  }

  const trialByTemplate = new Map<string, { activated_at: string; expires_at: string }>();
  const firstPublicationByTemplate = new Map<string, string>();
  for (const trial of trials) {
    if (typeof trial.template_id === "string" && typeof trial.activated_at === "string" &&
        typeof trial.expires_at === "string") {
      trialByTemplate.set(trial.template_id, { activated_at: trial.activated_at, expires_at: trial.expires_at });
    }
  }
  for (const publication of firstPublications) {
    if (typeof publication.template_id === "string" && typeof publication.entitlement_source === "string") {
      firstPublicationByTemplate.set(publication.template_id, publication.entitlement_source);
    }
  }

  return records.map((record) => {
    const summary = toSiteSummary(record);
    if (!serverNowAvailable && summary.status === "published") summary.status = "unknown";
    const templateTrial = trialByTemplate.get(record.template_id);
    const templateTrialActive = Boolean(templateTrial &&
      Date.parse(templateTrial.activated_at) <= now &&
      Date.parse(templateTrial.expires_at) > now);
    if (serverNowAvailable && summary.status === "published" && !entitlementBySite.get(record.id) &&
        !accountComplimentaryAccess && !templateTrialActive) {
      summary.status = "expired";
    }
    const activeExpiry = activeExpiryBySite.get(record.id);
    const latestExpiry = latestExpiryBySite.get(record.id);
    const continuousPublishingExpiresAt = continuousExpiryBySite.get(record.id);
    const latestEffectiveExpiryCandidates = [latestExpiry, accountOverrideExpiry]
      .filter((value): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)));
    const publishingExpiresAt = latestEffectiveExpiryCandidates.length
      ? latestEffectiveExpiryCandidates.reduce((latest, value) => Date.parse(value) > Date.parse(latest) ? value : latest)
      : undefined;
    const currentExpiryTimestamp = activeExpiry ? Date.parse(activeExpiry) : Number.NaN;
    const totalExpiryTimestamp = continuousPublishingExpiresAt ? Date.parse(continuousPublishingExpiresAt) : Number.NaN;
    const currentPublishingDaysRemaining = Number.isFinite(currentExpiryTimestamp) && currentExpiryTimestamp > now
      ? Math.max(0, Math.ceil((currentExpiryTimestamp - now) / 86_400_000))
      : undefined;
    const publishingDaysRemaining = Number.isFinite(totalExpiryTimestamp) && totalExpiryTimestamp > now
      ? Math.max(0, Math.ceil((totalExpiryTimestamp - now) / 86_400_000))
      : undefined;
    const upcomingPublishingPlans = (upcomingPlansBySite.get(record.id) ?? [])
      .sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt));
    return {
      ...summary,
      unreadEnquiryCount: unreadCountBySite.get(record.id),
      currentPublishingStartsAt: activeStartsAtBySite.get(record.id),
      currentPublishingExpiresAt: activeExpiry,
      currentPublishingDaysRemaining,
      publishingExpiresAt,
      continuousPublishingExpiresAt,
      latestPurchasedPublishingExpiresAt: latestExpiry,
      publishingDaysRemaining,
      upcomingPublishingPlans,
      publishingEntitlementSource: activeSourceBySite.get(record.id),
      hasPaidEntitlement: paidEntitlementSiteIds.has(record.id),
      trialStartedAt: trialByTemplate.get(record.template_id)?.activated_at,
      trialExpiresAt: trialByTemplate.get(record.template_id)?.expires_at,
      trialUsed: trialByTemplate.has(record.template_id),
      firstPublicationSource: firstPublicationByTemplate.get(record.template_id),
      trialStatusAvailable: serverNowAvailable,
      serverNow,
      deletion: deletionBySite.get(record.id),
      accountComplimentaryPermanent,
    };
  });
}
