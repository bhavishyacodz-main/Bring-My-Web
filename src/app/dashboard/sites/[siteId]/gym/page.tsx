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
    paid_count: number;
    pending_count: number;
    total_payment_count: number;
  } | null;
};

function toExpiryRecords(rows: ExpiryRow[] | null | undefined) {
  return (rows ?? []).map((row) => ({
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

  const initialExpiryRows = [...(Array.isArray(bootstrap.expiring) ? bootstrap.expiring : []), ...(Array.isArray(bootstrap.expired) ? bootstrap.expired : [])];
  const initialMembershipIds = [...new Set(initialExpiryRows.map(row => row.membership_id))];
  let reminderMetadataUnavailable = false;
  if (initialMembershipIds.length) {
    const { data: reminderMetadata, error: reminderMetadataError } = await supabase.rpc("gym_latest_reminder_metadata_readonly", {
      p_site_id: siteId,
      p_membership_ids: initialMembershipIds,
    });
    if (!reminderMetadataError && Array.isArray(reminderMetadata)) {
      const validReminderMetadata = reminderMetadata.filter(
        (row: unknown): row is { membership_id: string; recorded_at: string } => {
          if (!row || typeof row !== "object") return false;
          const candidate = row as { membership_id?: unknown; recorded_at?: unknown };
          return typeof candidate.membership_id === "string" && typeof candidate.recorded_at === "string";
        },
      );
      const latestByMembership = new Map(
        validReminderMetadata.map((row) => [row.membership_id, row.recorded_at] as const),
      );
      for (const row of initialExpiryRows) row.latest_reminder_at = latestByMembership.get(row.membership_id) ?? null;
    } else {
      reminderMetadataUnavailable = true;
      for (const row of initialExpiryRows) row.reminder_metadata_available = false;
    }
  }

  const now = new Date().toISOString();
  const configuredPublicOrigin = process.env.NEXT_PUBLIC_APP_URL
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
  const activeEntitlement = bootstrap.active_entitlement;
  const latestEntitlement = bootstrap.latest_entitlement;
  const deletionPending = bootstrap.deletion_pending === true;
  const publicationEntitlement = bootstrap.publication_entitlement;
  const trialContractAvailable = Boolean(publicationEntitlement &&
    Object.prototype.hasOwnProperty.call(publicationEntitlement, "trial_eligible") &&
    Object.prototype.hasOwnProperty.call(publicationEntitlement, "trial_used"));
  const trialAvailable = trialContractAvailable && publicationEntitlement?.trial_eligible === true;
  const trialUsed = trialContractAvailable && publicationEntitlement?.trial_used === true;
  const entitlementSource = trialContractAvailable && typeof publicationEntitlement?.entitlement_source === "string"
    ? publicationEntitlement.entitlement_source
    : null;
  const entitlementExpiry = trialContractAvailable && typeof publicationEntitlement?.expires_at === "string"
    ? publicationEntitlement.expires_at
    : activeEntitlement?.expires_at ?? null;
  const hasAccess = (publicationEntitlement?.entitled === true || Boolean(activeEntitlement)) && !deletionPending;
  const readOnlyReason = deletionPending
    ? "deletion-pending"
    : trialAvailable
      ? "trial-available"
      : !trialContractAvailable && !activeEntitlement
        ? "status-unavailable"
        : trialUsed && (!entitlementExpiry || Date.parse(entitlementExpiry) <= Date.parse(now))
          ? "trial-expired"
          : "subscription-expired";

  const summaryValues = bootstrap.summary && ["total_members", "active_members", "expiring_soon", "expired"].every((key) => Number.isSafeInteger(bootstrap.summary?.[key as keyof NonNullable<GymDashboardBootstrap["summary"]>]) && Number(bootstrap.summary?.[key as keyof NonNullable<GymDashboardBootstrap["summary"]>]) >= 0) ? bootstrap.summary : null;
  const financialValues = bootstrap.financial && ["paid_total_inr", "paid_count", "pending_count", "total_payment_count"].every((key) => Number.isSafeInteger(bootstrap.financial?.[key as keyof NonNullable<GymDashboardBootstrap["financial"]>]) && Number(bootstrap.financial?.[key as keyof NonNullable<GymDashboardBootstrap["financial"]>]) >= 0) ? bootstrap.financial : null;
  const initialLoadWarning = [
    !summaryValues || !financialValues ? "Some dashboard totals are temporarily unavailable. Refresh to retry; unavailable values are not shown as zero." : "",
    reminderMetadataUnavailable ? "Latest reminder timestamps could not be loaded. Renewal eligibility remains available; refresh to retry reminder history." : "",
  ].filter(Boolean).join(" ");
  return <GymWorkspace
    key={siteId}
    readOnly={!hasAccess}
    readOnlyReason={readOnlyReason}
    siteId={siteId}
    canonicalPublicOrigin={canonicalPublicOrigin}
    siteName={bootstrap.site.name}
    initialProfile={bootstrap.profile}
    initialPlans={bootstrap.plans ?? []}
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
    initialExpiringMembers={toExpiryRecords(bootstrap.expiring)}
    initialExpiredMembers={toExpiryRecords(bootstrap.expired)}
    initialFinancialSummary={financialValues ? {
      paid_total_inr: financialValues.paid_total_inr,
      paid_count: financialValues.paid_count,
      pending_count: financialValues.pending_count,
      total_payment_count: financialValues.total_payment_count,
    } : null}
    subscriptionCurrentStartsAt={hasAccess && entitlementSource === "trial" ? activeEntitlement?.starts_at ?? null : null}
    subscriptionCurrentExpiresAt={hasAccess ? entitlementExpiry : null}
    trialServerNow={now}
    subscriptionSource={entitlementSource}
    subscriptionExpiresAt={latestEntitlement?.expires_at ?? activeEntitlement?.expires_at ?? null}
    upcomingSubscriptionPlans={(bootstrap.upcoming_entitlements ?? []).map((item) => ({
      startsAt: item.starts_at,
      expiresAt: item.expires_at,
      durationDays: item.plan_duration_days,
      amountInr: item.price_paid_inr,
    }))}
  />;
}
