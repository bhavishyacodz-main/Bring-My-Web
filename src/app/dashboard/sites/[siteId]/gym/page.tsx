import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth/require-user";
import { GymWorkspace } from "@/features/gym/gym-workspace";
export const dynamic = "force-dynamic";
export const metadata = { title: "Gym Membership Manager" };

export default async function GymManagerPage({params}:{params:Promise<{siteId:string}>}) {
  const {siteId}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(siteId)) notFound();
  const user=await requireUser("/dashboard/sites/"+encodeURIComponent(siteId)+"/gym");
  const supabase=await createClient();
  const {data:site,error:siteError}=await supabase.from("sites").select("id,name")
    .eq("id",siteId).eq("user_id",user.id).eq("template_id","tpl_gym_membership_manager_v1").maybeSingle();
  if(siteError) throw new Error("The gym workspace could not be loaded.");
  if(!site) notFound();

  const now=new Date().toISOString();
  const {data:entitlements,error:entitlementError}=await supabase.from("site_publish_entitlements")
    .select("id,starts_at,expires_at").eq("site_id",siteId).eq("owner_id",user.id)
    .order("expires_at",{ascending:false}).limit(20);
  if(entitlementError) throw new Error("Gym subscription status could not be checked.");
  const entitlement=entitlements?.find(item=>item.starts_at<=now&&item.expires_at>now)??entitlements?.[0]??null;
  const hasAccess=Boolean(entitlement&&entitlement.starts_at<=now&&entitlement.expires_at>now);

  const [profile,plans,members,payments,memberships,reminders,summary]=await Promise.all([
    supabase.from("gym_profiles").select("site_id,gym_name,whatsapp_number,email,location").eq("site_id",siteId).maybeSingle(),
    supabase.from("gym_membership_plans").select("id,name,duration_months,price_inr,is_active").eq("site_id",siteId).order("duration_months"),
    supabase.from("gym_members").select("id,name,whatsapp_number,email,location,whatsapp_consent,created_at",{count:"exact"}).eq("site_id",siteId).order("created_at",{ascending:false}).range(0,49),
    supabase.from("gym_payments").select("id,member_id,plan_id,amount_inr,payment_method,status,note,created_at,paid_at,cancelled_at",{count:"exact"}).eq("site_id",siteId).order("created_at",{ascending:false}).range(0,49),
    supabase.from("gym_memberships").select("id,member_id,plan_id,payment_id,starts_on,expires_on,created_at",{count:"exact"}).eq("site_id",siteId).order("created_at",{ascending:false}).range(0,999),
    supabase.from("gym_reminder_logs").select("id,member_id,membership_id,reminder_type,recorded_at",{count:"exact"}).eq("site_id",siteId).order("recorded_at",{ascending:false}).range(0,99),
    supabase.rpc("gym_dashboard_summary_readonly",{p_site_id:siteId})
  ]);
  if([profile,plans,members,payments,memberships,reminders,summary].some(x=>x.error)) throw new Error("Gym membership data could not be loaded.");
  const summaryValues=summary.data?.[0]??{total_members:members.count??0,active_members:0,expiring_soon:0,expired:0};

  return <GymWorkspace key={JSON.stringify([profile.data,plans.data,members.data,payments.data,memberships.data,reminders.data,summaryValues])}
    readOnly={!hasAccess} siteId={siteId} siteName={site.name} initialProfile={profile.data}
    initialPlans={plans.data??[]} initialMembers={members.data??[]} initialPayments={payments.data??[]}
    initialMemberCount={members.count??members.data?.length??0} initialPaymentCount={payments.count??payments.data?.length??0}
    initialMembershipCount={memberships.count??memberships.data?.length??0} initialReminderCount={reminders.count??reminders.data?.length??0}
    initialMemberships={memberships.data??[]} initialReminders={reminders.data??[]} initialSummary={{
      total_members:Number(summaryValues.total_members??0),active_members:Number(summaryValues.active_members??0),
      expiring_soon:Number(summaryValues.expiring_soon??0),expired:Number(summaryValues.expired??0)
    }} subscriptionExpiresAt={entitlement?.expires_at??now}/>;
}
