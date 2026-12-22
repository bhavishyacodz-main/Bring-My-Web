import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GymJoinForm } from "@/features/gym/gym-join-form";
export const dynamic = "force-dynamic";
export const metadata = { title: "Join this gym" };
export default async function GymJoinPage({params}:{params:Promise<{siteId:string}>}) {
  const {siteId}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(siteId)) notFound();
  const supabase=await createClient();
  const {data,error}=await supabase.rpc("gym_get_public_profile",{p_site_id:siteId});
  const profile=Array.isArray(data)?data[0]:null;
  if(error||!profile) notFound();
  return <GymJoinForm siteId={siteId} gymName={profile.gym_name} location={profile.location}/>;
}
