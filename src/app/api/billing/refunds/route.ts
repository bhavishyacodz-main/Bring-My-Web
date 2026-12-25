import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";

export const dynamic="force-dynamic";

async function readBoundedJson(request:Request):Promise<unknown|null>{
 const length=request.headers.get("content-length");
 if(length&&(!/^\d+$/.test(length)||Number(length)>4096))return null;
 if(!request.body)return null;
 const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>4096){await reader.cancel();throw new RangeError("BODY_TOO_LARGE");}chunks.push(value);}}
 catch(cause){if(cause instanceof RangeError)throw cause;return null;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;}catch{return null;}
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request:Request){
 const supabase=await createClient();
 const {data:auth,error:authError}=await supabase.auth.getUser();
 if(authError||!auth.user)return NextResponse.json({error:"Authentication required."},{status:401});
 const url=new URL(request.url);
 const rawOffset=url.searchParams.get("offset")??"0";
 const offset=Number(rawOffset);
 if(!/^\d+$/.test(rawOffset)||!Number.isSafeInteger(offset)||offset<0||offset>1000000)return NextResponse.json({error:"The refund history page is invalid."},{status:400});
 const pageSize=25;
 const {data,error}=await supabase.from("billing_refund_requests")
  .select("id,billing_order_id,amount_inr,reason,mobile_number,refund_window_eligible,refund_window_reason,status,review_note,refund_reference,created_at,reviewed_at,completed_at")
  .eq("owner_id",auth.user.id).order("created_at",{ascending:false}).range(offset,offset+pageSize);
 if(error)return NextResponse.json({error:"Refund requests are temporarily unavailable."},{status:503});
 const rows=data??[];
 const page=rows.slice(0,pageSize);
 const orderIds=[...new Set(page.map((refund)=>refund.billing_order_id).filter((id):id is string=>typeof id==="string"))];
 const {data:orderRows,error:orderError}=orderIds.length
  ? await supabase.from("billing_orders")
    .select("id,site_name_snapshot,site_name_snapshot_source,template_id,duration_days")
    .eq("owner_id",auth.user.id)
    .in("id",orderIds)
  : {data:[],error:null};
 const orderById=new Map((orderRows??[]).map((order)=>[order.id,order]));
 const refunds=page.map((refund)=>({
  ...refund,
  site_name_snapshot:orderById.get(refund.billing_order_id)?.site_name_snapshot??"Website identity unavailable",
  site_name_snapshot_source:orderById.get(refund.billing_order_id)?.site_name_snapshot_source??"unknown",
  template_id:orderById.get(refund.billing_order_id)?.template_id??null,
  duration_days:orderById.get(refund.billing_order_id)?.duration_days??null,
  website_identity_available:!orderError&&orderById.has(refund.billing_order_id),
 }));
 return NextResponse.json({refunds,nextOffset:rows.length>pageSize?offset+pageSize:null},{headers:{"Cache-Control":"private,no-store"}});
}

export async function POST(request:Request){
 if(!isSameOriginRequest(request))return NextResponse.json({error:"This request origin is not allowed."},{status:403});
 const supabase=await createClient();
 const {data:auth,error:authError}=await supabase.auth.getUser();
 if(authError||!auth.user)return NextResponse.json({error:"Authentication required."},{status:401});
 const length=request.headers.get("content-length");
 if(length&&(!/^\d+$/.test(length)||Number(length)>4096))return NextResponse.json({error:"The request is too large."},{status:413});
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")?.trim() ?? ""))return NextResponse.json({error:"A JSON request is required."},{status:415});
 let body:unknown|null;
 try{body=await readBoundedJson(request);}catch(cause){if(cause instanceof RangeError)return NextResponse.json({error:"The request is too large."},{status:413});return NextResponse.json({error:"A valid JSON request is required."},{status:400});}
 if(body===null)return NextResponse.json({error:"A valid JSON request under 4 KB is required."},{status:400});
 if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"The refund request is invalid."},{status:400});
 const payload=body as Record<string,unknown>;
 if(Object.keys(payload).some((key)=>!["orderId","reason","mobileNumber"].includes(key))||
  typeof payload.orderId!=="string"||!UUID.test(payload.orderId)||
  typeof payload.reason!=="string"||payload.reason.trim().length<10||payload.reason.trim().length>1000||
  typeof payload.mobileNumber!=="string"||payload.mobileNumber.length>32||
  !/^[+]?([0-9\s().-]){8,24}$/.test(payload.mobileNumber)||payload.mobileNumber.replace(/[^0-9]/g,"").length<8||payload.mobileNumber.replace(/[^0-9]/g,"").length>15){
  return NextResponse.json({error:"Choose a paid order, provide a valid mobile number, and enter a reason between 10 and 1,000 characters."},{status:400});
 }
 const {data,error}=await supabase.rpc("request_billing_refund",{
  p_billing_order_id:payload.orderId,p_reason:payload.reason.trim(),p_mobile_number:payload.mobileNumber.trim(),
 });
 if(error){
  const status=error.code==="P0002"?404:error.code==="22023"?400:error.code==="P0001"?409:503;
  return NextResponse.json({error:"This payment could not be submitted for refund review."},{status});
 }
 const result=Array.isArray(data)?data[0]:null;
 if(!result||typeof result!=="object"||Array.isArray(result)||
  typeof result.refund_request_id!=="string"||!UUID.test(result.refund_request_id)||
  !Number.isSafeInteger(result.amount_inr)||result.amount_inr<1||
  typeof result.status!=="string"||!["pending","approved","rejected","completed"].includes(result.status)){
  return NextResponse.json({error:"The refund request could not be confirmed. Refresh your payment history before retrying."},{status:503,headers:{"Cache-Control":"no-store"}});
 }
 const refund={id:result.refund_request_id,status:result.status,amount_inr:result.amount_inr};
 return NextResponse.json({refund},{status:201,headers:{"Cache-Control":"no-store"}});
}
