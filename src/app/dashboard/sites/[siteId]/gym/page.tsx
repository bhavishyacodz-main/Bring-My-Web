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
    },
    days: Number(row.days_remaining),
  }));
}

export default async function GymManagerPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(siteId)) notFound();
  const user = await requireUser("/dashboard/sites/" + encodeURIComponent(siteId) + "/gym");
  const supabase = await createClient();
  const { data: site, error: siteError } = await supabase.from("sites").select("id,name")
    .eq("id", siteId).eq("user_id", user.id).eq("template_id", "tpl_gym_membership_manager_v1").maybeSingle();
  if (siteError) throw new Error("The gym workspace could not be loaded.");
  if (!site) notFound();

  const now = new Date().toISOString();
  const [activeEntitlementResult, latestEntitlementResult, upcomingEntitlementsResult, deletionRequestResult, publicationEntitlementResult] = await Promise.all([
    supabase.from("site_publish_entitlements").select("id,starts_at,expires_at")
      .eq("site_id", siteId).eq("owner_id", user.id)
      .lte("starts_at", now).gt("expires_at", now)
      .order("expires_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("site_publish_entitlements").select("id,starts_at,expires_at")
      .eq("site_id", siteId).eq("owner_id", user.id)
      .order("expires_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("site_publish_entitlements").select("id,starts_at,expires_at,plan_duration_days,price_paid_inr")
      .eq("site_id", siteId).eq("owner_id", user.id).gt("starts_at", now)
      .order("starts_at", { ascending: true }),
    supabase.from("site_deletion_requests").select("site_id")
      .eq("site_id", siteId).eq("owner_id", user.id).eq("status", "pending").maybeSingle(),
    supabase.rpc("get_my_site_publication_entitlement", { p_site_id: siteId }),
  ]);
  if (activeEntitlementResult.error || latestEntitlementResult.error || upcomingEntitlementsResult.error || deletionRequestResult.error) {
    throw new Error("Gym subscription and website status could not be checked.");
  }
  const activeEntitlement = activeEntitlementResult.data;
  const latestEntitlement = latestEntitlementResult.data;
  const deletionPending = Boolean(deletionRequestResult.data);
  const publicationEntitlement = Array.isArray(publicationEntitlementResult.data)
    ? publicationEntitlementResult.data[0]
    : publicationEntitlementResult.data;
  const trialContractAvailable = !publicationEntitlementResult.error &&
    Boolean(publicationEntitlement && typeof publicationEntitlement === "object" &&
      Object.prototype.hasOwnProperty.call(publicationEntitlement, "trial_eligible") &&
      Object.prototype.hasOwnProperty.call(publicationEntitlement, "trial_used"));
  const trialAvailable = trialContractAvailable && publicationEntitlement.trial_eligible === true;
  const trialUsed = trialContractAvailable && publicationEntitlement.trial_used === true;
  const entitlementSource = trialContractAvailable && typeof publicationEntitlement.entitlement_source === "string"
    ? publicationEntitlement.entitlement_source
    : null;
  const entitlementExpiry = trialContractAvailable && typeof publicationEntitlement.expires_at === "string"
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

  const [profile, plans, members, payments, memberships, reminders, summary, expiring, expired, financial] = await Promise.all([
    supabase.from("gym_profiles").select("site_id,gym_name,whatsapp_number,email,location").eq("site_id", siteId).maybeSingle(),
    supabase.from("gym_membership_plans").select("id,name,duration_months,price_inr,is_active").eq("site_id", siteId).order("duration_months"),
    supabase.from("gym_members").select("id,name,whatsapp_number,email,location,whatsapp_consent,created_at", { count: "exact" }).eq("site_id", siteId).order("created_at", { ascending: false }).range(0, 49),
    supabase.from("gym_payments").select("id,member_id,plan_id,amount_inr,payment_method,status,note,requested_starts_on,created_at,paid_at,cancelled_at,member:gym_members!gym_payments_member_id_site_id_owner_id_fkey(name),plan:gym_membership_plans!gym_payments_plan_id_site_id_owner_id_fkey(name)", { count: "exact" }).eq("site_id", siteId).order("created_at", { ascending: false }).range(0, 49),
    supabase.from("gym_memberships").select("id,member_id,plan_id,payment_id,starts_on,expires_on,created_at", { count: "exact" }).eq("site_id", siteId).order("created_at", { ascending: false }).range(0, 49),
    supabase.from("gym_reminder_logs").select("id,member_id,membership_id,reminder_type,recorded_at", { count: "exact" }).eq("site_id", siteId).order("recorded_at", { ascending: false }).range(0, 99),
    supabase.rpc("gym_dashboard_summary_readonly", { p_site_id: siteId }),
    supabase.rpc("gym_membership_expiry_readonly", { p_site_id: siteId, p_status: "expiring", p_limit: 50, p_offset: 0 }),
    supabase.rpc("gym_membership_expiry_readonly", { p_site_id: siteId, p_status: "expired", p_limit: 50, p_offset: 0 }),
    supabase.rpc("gym_dashboard_financial_summary_readonly", { p_site_id: siteId }),
  ]);
  if ([profile, plans, members, payments, memberships, reminders, summary, expiring, expired, financial].some(x => x.error)) {
    throw new Error("Gym membership data could not be loaded.");
  }
  const summaryValues = summary.data?.[0] ?? { total_members: members.count ?? 0, active_members: 0, expiring_soon: 0, expired: 0 };
  const expiringRows = (expiring.data ?? []) as ExpiryRow[];
  const expiredRows = (expired.data ?? []) as ExpiryRow[];
  const financialValues = financial.data?.[0] ?? { paid_total_inr: 0, paid_count: 0, pending_count: 0, total_payment_count: 0 };
  const paymentRecords = (payments.data ?? []).map((payment) => ({
    ...payment,
    member: payment.member?.[0] ?? null,
    plan: payment.plan?.[0] ?? null,
  }));

  return <GymWorkspace
    key={JSON.stringify([profile.data, plans.data, members.data, payments.data, memberships.data, reminders.data, summaryValues, expiringRows, expiredRows, financialValues])}
    readOnly={!hasAccess}
    readOnlyReason={readOnlyReason}
    siteId={siteId}
    siteName={site.name}
    initialProfile={profile.data}
    initialPlans={plans.data ?? []}
    initialMembers={members.data ?? []}
    initialPayments={paymentRecords}
    initialMemberCount={members.count ?? members.data?.length ?? 0}
    initialPaymentCount={payments.count ?? payments.data?.length ?? 0}
    initialMembershipCount={memberships.count ?? memberships.data?.length ?? 0}
    initialReminderCount={reminders.count ?? reminders.data?.length ?? 0}
    initialMemberships={memberships.data ?? []}
    initialReminders={reminders.data ?? []}
    initialSummary={{
      total_members: Number(summaryValues.total_members ?? 0),
      active_members: Number(summaryValues.active_members ?? 0),
      expiring_soon: Number(summaryValues.expiring_soon ?? 0),
      expired: Number(summaryValues.expired ?? 0),
    }}
    initialExpiringMembers={toExpiryRecords(expiringRows)}
    initialExpiredMembers={toExpiryRecords(expiredRows)}
    initialFinancialSummary={{
      paid_total_inr: Number(financialValues.paid_total_inr ?? 0),
      paid_count: Number(financialValues.paid_count ?? 0),
      pending_count: Number(financialValues.pending_count ?? 0),
      total_payment_count: Number(financialValues.total_payment_count ?? 0),
    }}
    subscriptionCurrentExpiresAt={hasAccess ? entitlementExpiry : null}
    subscriptionSource={entitlementSource}
    subscriptionExpiresAt={latestEntitlement?.expires_at ?? activeEntitlement?.expires_at ?? null}
    upcomingSubscriptionPlans={(upcomingEntitlementsResult.data ?? []).map((item) => ({
      startsAt: item.starts_at,
      expiresAt: item.expires_at,
      durationDays: item.plan_duration_days,
      amountInr: item.price_paid_inr,
    }))}
  />;
}
