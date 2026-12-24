import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GymJoinForm } from "@/features/gym/gym-join-form";
import { getPublicSitePublication } from "@/server/sites/public-site";
export const dynamic = "force-dynamic";
export const metadata = { title: "Join this gym" };
export default async function GymJoinPage({params}:{params:Promise<{siteId:string}>}) {
  const {siteId}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(siteId)) notFound();
  const supabase=await createClient();
  const [{data,error},publication]=await Promise.all([
    supabase.rpc("gym_get_public_profile",{p_site_id:siteId}),
    getPublicSitePublication(siteId).catch(()=>null),
  ]);
  const profile=Array.isArray(data)?data[0]:null;
  if(error||!profile) notFound();
  const headerSection=publication?.document.sections.find(section=>section.type==="header");
  const headerProps=headerSection?.props as Record<string,unknown>|undefined;
  const candidateLogoAssetId=headerProps&&typeof headerProps.logoAssetId==="string"?headerProps.logoAssetId:"";
  const logoAssetId=publication&&candidateLogoAssetId&&publication.assetIds.includes(candidateLogoAssetId)?candidateLogoAssetId:"";
  const logoUrl=logoAssetId?"/api/public/sites/"+encodeURIComponent(siteId)+"/assets/"+encodeURIComponent(logoAssetId):"";
  const metadata=publication?.document.metadata as Record<string,unknown>|undefined;
  const themeTokens=metadata?.themeTokens as Record<string,unknown>|undefined;
  const validColor=(value:unknown):value is string=>typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value);
  const accentToken=themeTokens?.["gym.accent"];
  const backgroundToken=themeTokens?.["gym.background"];
  const accentColor=validColor(accentToken)?accentToken:"#ff571a";
  const backgroundColor=validColor(backgroundToken)?backgroundToken:"#131419";
  return <GymJoinForm siteId={siteId} gymName={profile.gym_name} location={profile.location} brandLogoUrl={logoUrl} accentColor={accentColor} backgroundColor={backgroundColor}/>;
}
