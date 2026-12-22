import { notFound, redirect } from "next/navigation";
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
  const {data:entitlements,error:entitlementError}=await supabase.from("site_publish_entitlements").select("id,expires_at")
    .eq("site_id",siteId).eq("owner_id",user.id).lte("starts_at",now).gt("expires_at",now).order("expires_at",{ascending:false}).limit(1);
  if(entitlementError) throw new Error("Gym subscription status could not be checked.");
  if(!entitlements?.length) redirect("/dashboard/billing?site="+encodeURIComponent(siteId)+"&duration=30");
  const [profile,plans,members,payments,memberships,reminders,summary]=await Promise.all([
    supabase.from("gym_profiles").select("site_id,gym_name,whatsapp_number,email,location").eq("site_id",siteId).maybeSingle(),
    supabase.from("gym_membership_plans").select("id,name,duration_months,price_inr,is_active").eq("site_id",siteId).order("duration_months"),
    supabase.from("gym_members").select("id,name,whatsapp_number,email,location,whatsapp_consent,created_at").eq("site_id",siteId).order("created_at",{ascending:false}).limit(1000),
    supabase.from("gym_payments").select("id,member_id,plan_id,amount_inr,payment_method,status,note,created_at,paid_at").eq("site_id",siteId).order("created_at",{ascending:false}).limit(200),
    supabase.from("gym_memberships").select("id,member_id,plan_id,payment_id,starts_on,expires_on,created_at").eq("site_id",siteId).order("created_at",{ascending:false}).limit(1000),
    supabase.from("gym_reminder_logs").select("id,member_id,membership_id,reminder_type,recorded_at").eq("site_id",siteId).order("recorded_at",{ascending:false}).limit(100),
    supabase.rpc("gym_dashboard_summary",{p_site_id:siteId})
  ]);
  if([profile,plans,members,payments,memberships,reminders,summary].some(x=>x.error)) throw new Error("Gym membership data could not be loaded.");
  return <GymWorkspace siteId={siteId} siteName={site.name} initialProfile={profile.data} initialPlans={plans.data??[]}
    initialMembers={members.data??[]} initialPayments={payments.data??[]} initialMemberships={memberships.data??[]}
    initialReminders={reminders.data??[]} initialSummary={{total_members:Number(summary.data?.[0]?.total_members??0),active_members:Number(summary.data?.[0]?.active_members??0),expiring_soon:Number(summary.data?.[0]?.expiring_soon??0),expired:Number(summary.data?.[0]?.expired??0)}} subscriptionExpiresAt={entitlements[0].expires_at}/>;
}
