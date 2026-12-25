import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic="force-dynamic";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request:Request){
  const supabase=await createClient();
  const {data:auth,error:authError}=await supabase.auth.getUser();
  if(authError||!auth.user)return NextResponse.json({error:"Authentication required."},{status:401,headers:{"Cache-Control":"no-store"}});
  const url=new URL(request.url);
  const rawLimit=url.searchParams.get("limit")??"25";
  const rawOffset=url.searchParams.get("offset")??"0";
  const limit=Number(rawLimit);
  const offset=Number(rawOffset);
  if(!/^\d+$/.test(rawLimit)||!Number.isSafeInteger(limit)||limit<1||limit>50||
     !/^\d+$/.test(rawOffset)||!Number.isSafeInteger(offset)||offset<0||offset>1000000){
    return NextResponse.json({error:"The trial-history page is invalid."},{status:400,headers:{"Cache-Control":"no-store"}});
  }
  const {data,error}=await supabase.from("site_template_trial_redemptions")
    .select("id,site_id,template_id,site_name_snapshot,site_name_snapshot_source,activated_at,expires_at")
    .eq("owner_id",auth.user.id)
    .order("activated_at",{ascending:false})
    .order("id",{ascending:false})
    .range(offset,offset+limit);
  if(error){
    console.error("[billing.trials] history query failed",{code:error.code??"UNKNOWN",message:error.message.slice(0,240)});
    return NextResponse.json({error:"Trial history is temporarily unavailable."},{status:503,headers:{"Cache-Control":"no-store"}});
  }
  const rows=data??[];
  const page=rows.slice(0,limit);
  const siteIds=[...new Set(page.map((trial)=>trial.site_id).filter((id):id is string=>typeof id==="string"&&UUID.test(id)))];
  let entitlementBySite=new Map<string,Record<string,unknown>>();
  if(siteIds.length){
    const {data:entitlements,error:entitlementError}=await supabase.rpc("get_my_site_publication_entitlements",{p_site_ids:siteIds});
    if(entitlementError||!Array.isArray(entitlements)){
      console.error("[billing.trials] entitlement lookup failed",{code:entitlementError?.code??"INVALID_RESPONSE",message:entitlementError?.message?.slice(0,240)??"The entitlement RPC returned an invalid response."});
      return NextResponse.json({error:"Current access details are temporarily unavailable. Trial history could not be verified."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
    entitlementBySite=new Map(entitlements.filter((item)=>item&&typeof item.site_id==="string").map((item)=>[item.site_id,item as Record<string,unknown>]));
  }
  const serverNow=new Date().toISOString();
  const now=Date.parse(serverNow);
  const trials=page.map((trial)=>{
    const entitlement=entitlementBySite.get(trial.site_id);
    const activated=Date.parse(trial.activated_at);
    const expiry=Date.parse(trial.expires_at);
    const source=typeof entitlement?.entitlement_source==="string"?entitlement.entitlement_source:null;
    const currentStatus=entitlement
      ? entitlement.entitled===true
        ? source==="payment"?"paid_active":source==="trial"?"trial_active":source==="complimentary"||source==="complimentary_override"?"complimentary_active":"active"
        : Number.isFinite(Date.parse(String(entitlement.total_expires_at??"")))&&Date.parse(String(entitlement.total_expires_at))>now
          ?"upcoming_access":"no_active_access"
      : "unknown";
    return {
      id:trial.id,
      site_id:trial.site_id,
      site_name:trial.site_name_snapshot,
      site_name_snapshot_source:trial.site_name_snapshot_source,
      template_id:trial.template_id,
      amount_inr:0,
      record_type:"trial" as const,
      activated_at:trial.activated_at,
      expires_at:trial.expires_at,
      status:Number.isFinite(activated)&&activated<=now&&Number.isFinite(expiry)&&expiry>activated?expiry>now?"active" as const:"expired" as const:"unknown" as const,
      current_entitlement_status:currentStatus,
    };
  });
  const hasMore=rows.length>limit;
  return NextResponse.json({trials,nextOffset:hasMore?offset+limit:null,serverNow},{headers:{"Cache-Control":"private,no-store"}});
}
