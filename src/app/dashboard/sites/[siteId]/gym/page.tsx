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
  const entitlement=entitlements?.[0]??null;\n  const hasAccess=Boolean(entitlement&&entitlement.starts_at<=now&&entitlement.expires_at>now);
  const [profile,plans,members,payments,memberships,reminders,summary]=await Promise.all([
    supabase.from("gym_profiles").select("site_id,gym_name,whatsapp_number,email,location").eq("site_id",siteId).maybeSingle(),
    supabase.from("gym_membership_plans").select("id,name,duration_months,price_inr,is_active").eq("site_id",siteId).order("duration_months"),
    supabase.from("gym_members").select("id,name,whatsapp_number,email,location,whatsapp_consent,created_at").eq("site_id",siteId).order("created_at",{ascending:false}).limit(1000),
    supabase.from("gym_payments").select("id,member_id,plan_id,amount_inr,payment_method,status,note,created_at,paid_at").eq("site_id",siteId).order("created_at",{ascending:false}).limit(200),
    supabase.from("gym_memberships").select("id,member_id,plan_id,payment_id,starts_on,expires_on,created_at").eq("site_id",siteId).order("created_at",{ascending:false}).limit(1000),
    supabase.from("gym_reminder_logs").select("id,member_id,membership_id,reminder_type,recorded_at").eq("site_id",siteId).order("recorded_at",{ascending:false}).limit(100),
    hasAccess ? supabase.rpc("gym_dashboard_summary",{p_site_id:siteId}) : Promise.resolve({data:null,error:null})
  ]);
  if([profile,plans,members,payments,memberships,reminders,summary].some(x=>x.error)) throw new Error("Gym membership data could not be loaded.");
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
  const membershipRows=memberships.data??[];
  const latestByMember=new Map<string,typeof membershipRows[number]>();
  for(const member of members.data??[]){
    const rows=membershipRows.filter(item=>item.member_id===member.id);
    const active=rows.filter(item=>item.starts_on<=today&&item.expires_on>=today).sort((a,b)=>b.expires_on.localeCompare(a.expires_on))[0];
    const future=rows.filter(item=>item.starts_on>today).sort((a,b)=>a.starts_on.localeCompare(b.starts_on))[0];
    const expired=rows.filter(item=>item.expires_on<today).sort((a,b)=>b.expires_on.localeCompare(a.expires_on))[0];
    const selected=active??future??expired;if(selected)latestByMember.set(member.id,selected);
  }
  const calculatedSummary={total_members:(members.data??[]).length,
    active_members:[...latestByMember.values()].filter(item=>item.starts_on<=today&&item.expires_on>=today).length,
    expiring_soon:[...latestByMember.values()].filter(item=>item.starts_on<=today&&item.expires_on>=today&&item.expires_on<=new Date(Date.parse(today+"T00:00:00Z")+7*86400000).toISOString().slice(0,10)).length,
    expired:[...latestByMember.values()].filter(item=>item.expires_on<today).length};
  const initialSummary=hasAccess?summary.data?.[0]:calculatedSummary;
  return <GymWorkspace readOnly={!hasAccess} siteId={siteId} siteName={site.name} initialProfile={profile.data} initialPlans={plans.data??[]}
    initialMembers={members.data??[]} initialPayments={payments.data??[]} initialMemberships={memberships.data??[]}
    initialReminders={reminders.data??[]} initialSummary={{total_members:Number(initialSummary?.total_members??initialSummary?.total_members??0),active_members:Number(initialSummary?.active_members??0),expiring_soon:Number(initialSummary?.expiring_soon??0),expired:Number(initialSummary?.expired??0)}} subscriptionExpiresAt={entitlement?.expires_at??now}/>;
}
