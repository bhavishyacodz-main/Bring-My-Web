import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";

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
 if(!(await hasOwnerStepUp(authClient)))return NextResponse.json({error:"Complete MFA verification before reviewing refunds."},{status:403});
 const {refundId}=await params;
 if(!UUID.test(refundId))return NextResponse.json({error:"Invalid refund request."},{status:400});
 const body=await readBoundedJson(request);
 if(body===null)return NextResponse.json({error:"Invalid review details under 4 KB."},{status:400});
 if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"Invalid review details."},{status:400});
 const payload=body as Record<string,unknown>;
 if(Object.keys(payload).some((key)=>!["decision","note"].includes(key))||
  (payload.decision!=="approved"&&payload.decision!=="rejected")||
  (payload.note!==undefined&&(typeof payload.note!=="string"||payload.note.length>1000))||
  (payload.decision==="rejected"&&(typeof payload.note!=="string"||payload.note.trim().length<10))){
  return NextResponse.json({error:"Choose approve or reject and provide a valid note."},{status:400});
 }
 try{
  const service=createServiceClient();
  const {data,error:reviewError}=await service.rpc("review_billing_refund",{
   p_refund_request_id:refundId,p_decision:payload.decision,p_review_note:typeof payload.note==="string"?payload.note:"",p_actor_id:auth.user.id,
  });
  if(reviewError||data!==true)return NextResponse.json({reviewed:false,error:"The refund request could not be reviewed because its current status no longer permits this action."},{status:409});
  return NextResponse.json({reviewed:true},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"Owner refund service is not configured."},{status:503});}
}
