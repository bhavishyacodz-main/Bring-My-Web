import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { fetchRazorpayOrder, isRazorpayKeyId, verifyRazorpayWebhookSignature } from "@/server/billing/razorpay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function readBoundedBody(request:Request):Promise<string|null>{
  if(!request.body)return null;
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;if(total>128*1024){await reader.cancel();throw new RangeError("BODY_TOO_LARGE");}
      chunks.push(value);
    }
  }catch(cause){if(cause instanceof RangeError)throw cause;return null;}finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  try{return new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return null;}
}

export async function POST(request:Request){
  const configuredMode=process.env.RAZORPAY_MODE??"test";
  if(configuredMode!=="test"&&configuredMode!=="live"){
    return NextResponse.json({error:"Payment webhook mode is invalid."},{status:503});
  }
  const mode=configuredMode;
  const keyId=process.env.RAZORPAY_KEY_ID;
  const keySecret=process.env.RAZORPAY_KEY_SECRET;
  const webhookSecret=process.env.RAZORPAY_WEBHOOK_SECRET;
  if(!isRazorpayKeyId(keyId,mode)||!keySecret||!webhookSecret){
    return NextResponse.json({error:"Payment webhook credentials do not match the configured mode."},{status:503});
  }
  const length=request.headers.get("content-length");
  if(length&&(!/^\d+$/.test(length)||Number(length)>128*1024)){
    return NextResponse.json({error:"Webhook payload is too large."},{status:413});
  }
  let rawBody:string|null;
  try{rawBody=await readBoundedBody(request);}catch(cause){if(cause instanceof RangeError)return NextResponse.json({error:"Webhook payload is too large."},{status:413});return NextResponse.json({error:"Invalid webhook payload."},{status:400});}
  const signature=request.headers.get("x-razorpay-signature")??"";
  if(rawBody===null||!verifyRazorpayWebhookSignature(rawBody,signature,webhookSecret)){
    return NextResponse.json({error:"Invalid webhook signature."},{status:401});
  }

  let event:unknown;
  try{event=JSON.parse(rawBody) as unknown;}catch{return NextResponse.json({error:"Invalid webhook payload."},{status:400});}
  if(!event||typeof event!=="object"||Array.isArray(event))return NextResponse.json({error:"Invalid webhook payload."},{status:400});
  const root=event as Record<string,unknown>;
  if(root.event!=="payment.captured")return NextResponse.json({received:true,ignored:true},{status:200});
  const payload=root.payload;
  if(!payload||typeof payload!=="object"||Array.isArray(payload))return NextResponse.json({error:"Invalid payment event."},{status:400});
  const paymentNode=(payload as Record<string,unknown>).payment;
  if(!paymentNode||typeof paymentNode!=="object"||Array.isArray(paymentNode))return NextResponse.json({error:"Invalid payment event."},{status:400});
  const payment=(paymentNode as Record<string,unknown>).entity;
  if(!payment||typeof payment!=="object"||Array.isArray(payment))return NextResponse.json({error:"Invalid payment event."},{status:400});
  const captured=payment as Record<string,unknown>;
  if(typeof captured.id!=="string"||!/^pay_[A-Za-z0-9]{8,40}$/.test(captured.id)||
    typeof captured.order_id!=="string"||!/^order_[A-Za-z0-9]{8,40}$/.test(captured.order_id)||
    typeof captured.amount!=="number"||!Number.isSafeInteger(captured.amount)||captured.amount<=0||
    captured.currency!=="INR"||captured.status!=="captured"){
    return NextResponse.json({error:"Invalid captured payment details."},{status:400});
  }

  try{
    const providerOrder=await fetchRazorpayOrder({
      credentials:{keyId,keySecret,mode},orderId:captured.order_id,
    });
    if(providerOrder.status!=="paid"||providerOrder.amount!==captured.amount||providerOrder.currency!=="INR"){
      return NextResponse.json({error:"Captured payment does not match the Razorpay order."},{status:409});
    }
    const service=createServiceClient();
    const {data,error}=await service.rpc("complete_billing_order",{
      p_razorpay_order_id:captured.order_id,
      p_razorpay_payment_id:captured.id,
      p_amount_paise:captured.amount,
      p_currency:captured.currency,
    });
    if(error||!Array.isArray(data)||data.length===0)return NextResponse.json({error:"Payment fulfilment is temporarily unavailable."},{status:503});
    return NextResponse.json({received:true},{status:200,headers:{"Cache-Control":"no-store"}});
  }catch{
    return NextResponse.json({error:"Payment fulfilment is temporarily unavailable."},{status:503});
  }
}
