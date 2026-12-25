import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";

export const dynamic="force-dynamic";

export async function GET(request:Request){
 const authClient=await createClient();
 const {data:auth,error}=await authClient.auth.getUser();
 if(error||!auth.user)return NextResponse.json({error:"Authentication required."},{status:401});
 if(!isOwnerUserId(auth.user.id))return NextResponse.json({error:"Owner access required."},{status:403});
 if(!(await hasOwnerStepUp(authClient)))return NextResponse.json({error:"Complete MFA verification before viewing customer refund details."},{status:403});
 try{
  const url=new URL(request.url);
  const rawOffset=url.searchParams.get("offset")??"0";
  const offset=Number(rawOffset);
  if(!/^\\d+$/.test(rawOffset)||!Number.isSafeInteger(offset)||offset<0||offset>1000000){
   return NextResponse.json({error:"The refund queue page is invalid."},{status:400});
  }
  const pageSize=50;
  const service=createServiceClient();
  const {data,error:queryError}=await service.from("billing_refund_requests")
   .select("id,billing_order_id,owner_id,amount_inr,reason,mobile_number,refund_window_eligible,refund_window_reason,status,review_note,refund_reference,created_at")
   .order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+pageSize);
  if(queryError)return NextResponse.json({error:"Refund requests could not be loaded."},{status:503});
  const rows=data??[];
  return NextResponse.json({refunds:rows.slice(0,pageSize),nextOffset:rows.length>pageSize?offset+pageSize:null},{headers:{"Cache-Control":"private,no-store"}});
 }catch{return NextResponse.json({error:"Owner refund service is not configured."},{status:503});}
}
