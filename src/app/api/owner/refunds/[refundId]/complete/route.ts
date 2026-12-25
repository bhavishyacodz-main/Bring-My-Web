import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { fetchRazorpayRefund, isRazorpayKeyId } from "@/server/billing/razorpay";

export const dynamic="force-dynamic";

async function readBoundedJson(request:Request):Promise<unknown|null>{
 const length=request.headers.get("content-length");
 if(length&&(!/^\d+$/.test(length)||Number(length)>4096))return null;
 if(!request.body)return null;
 const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>4096){await reader.cancel();return null;}chunks.push(value);}}
 catch{return null;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;}catch{return null;}
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request:Request,{params}:{params:Promise<{refundId:string}>}){
 if(!isSameOriginRequest(request))return NextResponse.json({error:"This request origin is not allowed."},{status:403});
 const authClient=await createClient();
 const {data:auth,error}=await authClient.auth.getUser();
 if(error||!auth.user)return NextResponse.json({error:"Authentication required."},{status:401});
 if(!isOwnerUserId(auth.user.id))return NextResponse.json({error:"Owner access required."},{status:403});
 if(!(await hasOwnerStepUp(authClient)))return NextResponse.json({error:"Complete MFA verification before processing refunds."},{status:403});
 const {refundId}=await params;
 if(!UUID.test(refundId))return NextResponse.json({error:"Invalid refund request."},{status:400});
 const body=await readBoundedJson(request);
 if(body===null)return NextResponse.json({error:"Invalid refund details under 4 KB."},{status:400});
 if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"Invalid refund details."},{status:400});
 const payload=body as Record<string,unknown>;
 if(Object.keys(payload).some((key)=>key!=="refundReference")||
  typeof payload.refundReference!=="string"||!/^rfnd_[A-Za-z0-9]{8,40}$/.test(payload.refundReference.trim())){
  return NextResponse.json({error:"Enter the completed refund reference from the payment provider."},{status:400});
 }
 try{
  const service=createServiceClient();
  const {data:refund,error:lookupError}=await service.from("billing_refund_requests")
   .select("amount_inr,status,billing_order_id").eq("id",refundId).maybeSingle();
  if(lookupError||!refund)return NextResponse.json({error:"Refund request is unavailable."},{status:404});
  if(refund.status!=="approved"&&refund.status!=="completed")return NextResponse.json({error:"Approve the refund request before recording completion."},{status:409});
  const {data:order,error:orderError}=await service.from("billing_orders")
   .select("razorpay_payment_id").eq("id",refund.billing_order_id).maybeSingle();
  if(orderError||!order||typeof order.razorpay_payment_id!=="string")return NextResponse.json({error:"The original provider payment could not be located."},{status:409});
  const {data:attempt,error:attemptError}=await service.from("billing_payment_attempts")
   .select("provider_mode,captured_payment_id").eq("billing_order_id",refund.billing_order_id)
   .eq("captured_payment_id",order.razorpay_payment_id).maybeSingle();
  if(attemptError||!attempt||attempt.captured_payment_id!==order.razorpay_payment_id)return NextResponse.json({error:"The original payment attempt cannot be matched safely. Manual reconciliation is required."},{status:409});
  if(attempt.provider_mode!=="test"&&attempt.provider_mode!=="live")return NextResponse.json({error:"The original payment mode was not recorded. Automatic refund verification is blocked; verify the original merchant payment record and reconcile manually."},{status:409});
  const mode=process.env.RAZORPAY_MODE??"test";
  if(attempt.provider_mode!==mode)return NextResponse.json({error:"Restore the original payment's Razorpay mode and matching credentials before verifying its refund."},{status:409});
  const keyId=process.env.RAZORPAY_KEY_ID;
  const keySecret=process.env.RAZORPAY_KEY_SECRET;
  if((mode!=="test"&&mode!=="live")||!isRazorpayKeyId(keyId,mode)||typeof keySecret!=="string"||keySecret.length===0||keySecret.trim()!==keySecret)return NextResponse.json({error:"The matching Razorpay mode is not configured."},{status:503});
  const providerRefund=await fetchRazorpayRefund({
   credentials:{keyId,keySecret,mode},paymentId:order.razorpay_payment_id,refundId:payload.refundReference.trim(),
  });
  if(providerRefund.status!=="processed"||providerRefund.amount!==refund.amount_inr*100){
   return NextResponse.json({error:"Razorpay has not confirmed a processed refund for the approved amount."},{status:409});
  }
  const {data,error:completeError}=await service.rpc("complete_billing_refund",{
   p_refund_request_id:refundId,p_refund_reference:payload.refundReference.trim(),
   p_amount_paise:refund.amount_inr*100,p_actor_id:auth.user.id,
  });
  if(completeError||!data)return NextResponse.json({error:"The refund completion could not be recorded."},{status:409});
  return NextResponse.json({completed:true},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"Owner refund service is not configured."},{status:503});}
}
