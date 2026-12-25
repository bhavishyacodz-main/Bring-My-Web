import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth/require-user";
import { GymWorkspace } from "@/features/gym/gym-workspace";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gym Membership Manager" };

type ExpiryRow = {
  member_id: string;
  member_name: string;
  whatsapp_number: string;
  email: string;
  location: string;
  whatsapp_consent: boolean;
  member_created_at: string;
  membership_id: string;
  plan_id: string;
  payment_id: string;
  starts_on: string;
  expires_on: string;
  membership_created_at: string;
  days_remaining: number;
  total_count: number;
  latest_reminder_at?: string | null;
  reminder_metadata_available?: boolean;
};

type Entitlement = { id: string; starts_at: string; expires_at: string };
type PublicationEntitlement = {
  entitled?: boolean;
  expires_at?: string | null;
  trial_eligible?: boolean;
  trial_used?: boolean;
  entitlement_source?: string | null;
};
type GymDashboardBootstrap = {
  server_now: string;
  site: { id: string; name: string };
  active_entitlement: Entitlement | null;
  latest_entitlement: Entitlement | null;
  upcoming_entitlements: Array<{
    starts_at: string;
    expires_at: string;
    plan_duration_days: number;
    price_paid_inr: number;
  }>;
  deletion_pending: boolean;
  publication_entitlement: PublicationEntitlement | null;
  profile: {
    site_id: string;
    gym_name: string;
    whatsapp_number: string;
    email: string;
    location: string;
  } | null;
  plans: Array<{
    id: string;
    name: string;
    duration_months: number;
    price_inr: number;
    is_active: boolean;
  }>;
  summary: {
    total_members: number;
    active_members: number;
    expiring_soon: number;
    expired: number;
  } | null;
  expiring: ExpiryRow[];
  expired: ExpiryRow[];
  financial: {
    paid_total_inr: number;
    paid_month_total_inr: number;
    paid_count: number;
    pending_total_inr: number;
    pending_count: number;
    total_payment_count: number;
  } | null;
};

function isExpiryRow(value: unknown): value is ExpiryRow {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Partial<ExpiryRow>;
  return typeof row.member_id === "string" && typeof row.member_name === "string" && row.member_name.trim().length > 0
    && typeof row.whatsapp_number === "string" && typeof row.email === "string"
    && typeof row.location === "string" && typeof row.whatsapp_consent === "boolean"
    && typeof row.member_created_at === "string" && Number.isFinite(Date.parse(row.member_created_at))
    && typeof row.membership_id === "string" && typeof row.plan_id === "string"
    && typeof row.payment_id === "string"
    && typeof row.starts_on === "string" && Number.isFinite(Date.parse(row.starts_on))
    && typeof row.expires_on === "string" && Number.isFinite(Date.parse(row.expires_on))
    && typeof row.membership_created_at === "string" && Number.isFinite(Date.parse(row.membership_created_at))
    && Number.isSafeInteger(row.days_remaining) && typeof row.total_count === "number" && Number.isSafeInteger(row.total_count) && row.total_count >= 0;
}

function toExpiryRecords(rows: unknown) {
  return (Array.isArray(rows) ? rows.filter(isExpiryRow) : []).map((row) => ({
    member: {
      id: row.member_id,
      name: row.member_name,
      whatsapp_number: row.whatsapp_number,
      email: row.email,
      location: row.location,
      whatsapp_consent: row.whatsapp_consent,
      created_at: row.member_created_at,
    },
    item: {
      id: row.membership_id,
      member_id: row.member_id,
      plan_id: row.plan_id,
      payment_id: row.payment_id,
      starts_on: row.starts_on,
      expires_on: row.expires_on,
      created_at: row.membership_created_at,
      latest_reminder_at: row.latest_reminder_at ?? null, reminder_metadata_available: row.reminder_metadata_available !== false,
    },
    days: Number(row.days_remaining),
  }));
}

export default async function GymManagerPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(siteId)) notFound();

  await requireUser("/dashboard/sites/" + encodeURIComponent(siteId) + "/gym");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("gym_dashboard_bootstrap", { p_site_id: siteId });
  if (error) {
    if (error.code === "P0002") notFound();
    throw new Error("The Gym Manager dashboard could not be loaded.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("The Gym Manager dashboard returned an invalid response.");
  }

  const bootstrap = data as unknown as GymDashboardBootstrap;
  if (!bootstrap.site?.id || bootstrap.site.id !== siteId || typeof bootstrap.site.name !== "string") notFound();

  const isValidEntitlement = (value: unknown): value is Entitlement => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const item = value as Partial<Entitlement>;
    return typeof item.id === "string" && typeof item.starts_at === "string"
      && Number.isFinite(Date.parse(item.starts_at)) && typeof item.expires_at === "string"
      && Number.isFinite(Date.parse(item.expires_at)) && Date.parse(item.expires_at) > Date.parse(item.starts_at);
  };
  const activeEntitlement = isValidEntitlement(bootstrap.active_entitlement) ? bootstrap.active_entitlement : null;
  const latestEntitlement = isValidEntitlement(bootstrap.latest_entitlement) ? bootstrap.latest_entitlement : null;
  const deletionPending = bootstrap.deletion_pending !== false;
  const publicationCandidate = bootstrap.publication_entitlement;
  const publicationEntitlement = publicationCandidate && typeof publicationCandidate === "object"
    && typeof publicationCandidate.entitled === "boolean"
    && typeof publicationCandidate.trial_eligible === "boolean"
    && typeof publicationCandidate.trial_used === "boolean"
    && (publicationCandidate.expires_at === null || (typeof publicationCandidate.expires_at === "string" && Number.isFinite(Date.parse(publicationCandidate.expires_at))))
    ? publicationCandidate : null;
  const validExpiringRows = Array.isArray(bootstrap.expiring) ? bootstrap.expiring.filter(isExpiryRow) : [];
  const validExpiredRows = Array.isArray(bootstrap.expired) ? bootstrap.expired.filter(isExpiryRow) : [];
  const validPlans = Array.isArray(bootstrap.plans) ? bootstrap.plans.filter(plan =>
    plan && typeof plan.id === "string" && typeof plan.name === "string"
    && Number.isSafeInteger(plan.duration_months) && plan.duration_months >= 1 && plan.duration_months <= 36
    && Number.isSafeInteger(plan.price_inr) && plan.price_inr >= 1 && typeof plan.is_active === "boolean"
  ) : [];
  const validProfile = bootstrap.profile && bootstrap.profile.site_id === siteId
    && typeof bootstrap.profile.gym_name === "string" && bootstrap.profile.gym_name.trim().length >= 2
    && typeof bootstrap.profile.whatsapp_number === "string"
    && typeof bootstrap.profile.email === "string" && typeof bootstrap.profile.location === "string"
    ? bootstrap.profile : null;
  const validUpcomingEntitlements = Array.isArray(bootstrap.upcoming_entitlements)
    ? bootstrap.upcoming_entitlements.filter(item =>
      item && typeof item.starts_at === "string" && Number.isFinite(Date.parse(item.starts_at))
      && typeof item.expires_at === "string" && Number.isFinite(Date.parse(item.expires_at))
      && Date.parse(item.expires_at) > Date.parse(item.starts_at)
      && Number.isSafeInteger(item.plan_duration_days) && item.plan_duration_days > 0
      && Number.isSafeInteger(item.price_paid_inr) && item.price_paid_inr >= 0
    ).sort((a,b) => a.starts_at.localeCompare(b.starts_at) || a.expires_at.localeCompare(b.expires_at))
    : [];
  const invalidBootstrapCollections = !Array.isArray(bootstrap.plans)
    || validPlans.length !== bootstrap.plans.length
    || !Array.isArray(bootstrap.expiring) || validExpiringRows.length !== bootstrap.expiring.length
    || !Array.isArray(bootstrap.expired) || validExpiredRows.length !== bootstrap.expired.length
    || !Array.isArray(bootstrap.upcoming_entitlements)
    || validUpcomingEntitlements.length !== bootstrap.upcoming_entitlements.length
    || (bootstrap.profile !== null && !validProfile)
    || typeof bootstrap.deletion_pending !== "boolean"
    || (bootstrap.active_entitlement !== null && !activeEntitlement)
    || (bootstrap.latest_entitlement !== null && !latestEntitlement)
    || (bootstrap.publication_entitlement !== null && !publicationEntitlement)
    || typeof bootstrap.server_now !== "string" || !Number.isFinite(Date.parse(bootstrap.server_now));

  const now = typeof bootstrap.server_now === "string" && Number.isFinite(Date.parse(bootstrap.server_now)) ? bootstrap.server_now : new Date().toISOString();
  const configuredPublicOrigin = process.env.NEXT_PUBLIC_APP_URL
    || process.env.APP_URL
    || process.env.RENDER_EXTERNAL_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : "");
  let canonicalPublicOrigin: string | null = null;
  try {
    const parsedOrigin = new URL(configuredPublicOrigin);
    if (parsedOrigin.protocol === "https:" || (process.env.NODE_ENV !== "production" && parsedOrigin.protocol === "http:")) {
      canonicalPublicOrigin = parsedOrigin.origin;
    }
  } catch {
    canonicalPublicOrigin = null;
  }
  const trialContractAvailable = Boolean(publicationEntitlement &&
    typeof publicationEntitlement.trial_eligible === "boolean" &&
    typeof publicationEntitlement.trial_used === "boolean" &&
    typeof publicationEntitlement.entitled === "boolean" &&
    (publicationEntitlement.expires_at === null || (typeof publicationEntitlement.expires_at === "string" && Number.isFinite(Date.parse(publicationEntitlement.expires_at)))));
  const trialAvailable = trialContractAvailable && publicationEntitlement?.trial_eligible === true;
  const trialUsed = trialContractAvailable && publicationEntitlement?.trial_used === true;
  const entitlementSource = typeof publicationEntitlement?.entitlement_source === "string"
    ? publicationEntitlement.entitlement_source
    : null;
  const entitlementExpiry = activeEntitlement?.expires_at
    ?? (entitlementSource === "trial" && typeof publicationEntitlement?.expires_at === "string"
      && Number.isFinite(Date.parse(publicationEntitlement.expires_at)) ? publicationEntitlement.expires_at : null);
  let continuousUpcomingExpiry: string | null = null;
  if (activeEntitlement && validUpcomingEntitlements.length) {
    let contiguousEnd = activeEntitlement.expires_at;
    let connectedUpcoming = false;
    for (const period of validUpcomingEntitlements) {
      if (Date.parse(period.starts_at) > Date.parse(contiguousEnd)) break;
      connectedUpcoming = true;
      if (Date.parse(period.expires_at) > Date.parse(contiguousEnd)) contiguousEnd = period.expires_at;
    }
    if (connectedUpcoming) continuousUpcomingExpiry = contiguousEnd;
  }
  const hasAccess = Boolean(activeEntitlement) && !deletionPending;
  const readOnlyReason = deletionPending
    ? "deletion-pending"
    : trialAvailable
      ? "trial-available"
      : (!trialContractAvailable || publicationEntitlement?.entitled === true) && !activeEntitlement
        ? "status-unavailable"
        : trialUsed && entitlementSource === "trial" && (!entitlementExpiry || Date.parse(entitlementExpiry) <= Date.parse(now))
          ? "trial-expired"
          : "subscription-expired";

  const summaryValues = bootstrap.summary && ["total_members", "active_members", "expiring_soon", "expired"].every((key) => Number.isSafeInteger(bootstrap.summary?.[key as keyof NonNullable<GymDashboardBootstrap["summary"]>]) && Number(bootstrap.summary?.[key as keyof NonNullable<GymDashboardBootstrap["summary"]>]) >= 0) ? bootstrap.summary : null;
  const financialValues = bootstrap.financial && ["paid_total_inr", "paid_month_total_inr", "paid_count", "pending_total_inr", "pending_count", "total_payment_count"].every((key) => Number.isSafeInteger(bootstrap.financial?.[key as keyof NonNullable<GymDashboardBootstrap["financial"]>]) && Number(bootstrap.financial?.[key as keyof NonNullable<GymDashboardBootstrap["financial"]>]) >= 0) ? bootstrap.financial : null;
  const invalidCollections = [
    !validProfile && bootstrap.profile !== null ? "gym profile" : "",
    !Array.isArray(bootstrap.plans) || validPlans.length !== bootstrap.plans.length ? "membership plans" : "",
    !Array.isArray(bootstrap.expiring) || validExpiringRows.length !== bootstrap.expiring.length ? "upcoming expiry records" : "",
    !Array.isArray(bootstrap.expired) || validExpiredRows.length !== bootstrap.expired.length ? "expired membership records" : "",
    !Array.isArray(bootstrap.upcoming_entitlements) || validUpcomingEntitlements.length !== bootstrap.upcoming_entitlements.length ? "upcoming access records" : "",
    typeof bootstrap.deletion_pending !== "boolean" ? "deletion status" : "",
    (bootstrap.active_entitlement !== null && !activeEntitlement) || (bootstrap.latest_entitlement !== null && !latestEntitlement) ? "subscription records" : "",
    bootstrap.publication_entitlement !== null && !publicationEntitlement ? "publishing access status" : "",
    typeof bootstrap.server_now !== "string" || !Number.isFinite(Date.parse(bootstrap.server_now)) ? "server date" : "",
  ].filter(Boolean);
  const initialLoadWarning = [
    !summaryValues || !financialValues ? "Dashboard totals could not be verified. They are shown as unavailable, not zero." : "",
    invalidCollections.length ? "Could not verify: " + invalidCollections.join(", ") + ". Retry before relying on these records." : invalidBootstrapCollections ? "Some Gym Manager details could not be verified. Retry before relying on membership or plan information." : "",
  ].filter(Boolean).join(" ");
  return <GymWorkspace
    key={siteId}
    readOnly={!hasAccess}
    readOnlyReason={readOnlyReason}
    siteId={siteId}
    canonicalPublicOrigin={canonicalPublicOrigin}
    siteName={bootstrap.site.name}
    initialProfile={validProfile}
    initialPlans={validPlans}
    initialLoadWarning={initialLoadWarning}
    initialMembers={[]}
    initialPayments={[]}
    initialMemberCount={0}
    initialPaymentCount={0}
    initialMembershipCount={0}
    initialReminderCount={0}
    initialMemberships={[]}
    initialReminders={[]}
    initialSummary={summaryValues ? {
      total_members: summaryValues.total_members,
      active_members: summaryValues.active_members,
      expiring_soon: summaryValues.expiring_soon,
      expired: summaryValues.expired,
    } : null}
    initialExpiringMembers={toExpiryRecords(validExpiringRows)}
    initialExpiredMembers={toExpiryRecords(validExpiredRows)}
    initialExpiringAvailable={Array.isArray(bootstrap.expiring) && validExpiringRows.length === bootstrap.expiring.length}
    initialExpiredAvailable={Array.isArray(bootstrap.expired) && validExpiredRows.length === bootstrap.expired.length}
    initialFinancialSummary={financialValues ? {
      paid_total_inr: financialValues.paid_total_inr,
      paid_month_total_inr: financialValues.paid_month_total_inr,
      paid_count: financialValues.paid_count,
      pending_total_inr: financialValues.pending_total_inr,
      pending_count: financialValues.pending_count,
      total_payment_count: financialValues.total_payment_count,
    } : null}
    subscriptionCurrentStartsAt={hasAccess && entitlementSource === "trial" ? activeEntitlement?.starts_at ?? null : null}
    subscriptionCurrentExpiresAt={hasAccess ? entitlementExpiry : null}
    trialServerNow={now}
    subscriptionSource={entitlementSource}
    subscriptionExpiresAt={continuousUpcomingExpiry}
    upcomingSubscriptionPlans={validUpcomingEntitlements.map((item) => ({
      startsAt: item.starts_at,
      expiresAt: item.expires_at,
      durationDays: item.plan_duration_days,
      amountInr: item.price_paid_inr,
    }))}
  />;
}
