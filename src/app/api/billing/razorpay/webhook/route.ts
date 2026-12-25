import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { fetchRazorpayOrder, fetchRazorpayOrderPayments, fetchRazorpayPayment, fetchRazorpayRefund, isRazorpayKeyId, verifyRazorpayWebhookSignature } from "@/server/billing/razorpay";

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
  if(!isRazorpayKeyId(keyId,mode)||typeof keySecret!=="string"||keySecret.length===0||keySecret.trim()!==keySecret||typeof webhookSecret!=="string"||webhookSecret.length===0||webhookSecret.trim()!==webhookSecret){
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
  const payload=root.payload;
  if(root.event==="refund.processed"){
    if(!payload||typeof payload!=="object"||Array.isArray(payload))return NextResponse.json({error:"Invalid refund event."},{status:400});
    const refundNode=(payload as Record<string,unknown>).refund;
    if(!refundNode||typeof refundNode!=="object"||Array.isArray(refundNode))return NextResponse.json({error:"Invalid refund event."},{status:400});
    const refundEntity=(refundNode as Record<string,unknown>).entity;
    if(!refundEntity||typeof refundEntity!=="object"||Array.isArray(refundEntity))return NextResponse.json({error:"Invalid refund event."},{status:400});
    const refund=refundEntity as Record<string,unknown>;
    if(typeof refund.id!=="string"||!/^rfnd_[A-Za-z0-9]{8,40}$/.test(refund.id)||
      typeof refund.payment_id!=="string"||!/^pay_[A-Za-z0-9]{8,40}$/.test(refund.payment_id)||
      typeof refund.amount!=="number"||!Number.isSafeInteger(refund.amount)||refund.amount<=0||
      refund.currency!=="INR"||refund.status!=="processed"){
      return NextResponse.json({error:"Invalid processed refund details."},{status:400});
    }
    try{
      const service=createServiceClient();
      // The refund webhook can arrive before the captured-payment webhook has
      // attached the payment ID to billing_orders. Resolve it through the
      // provider payment's order ID and the durable attempt ledger instead.
      const providerPayment=await fetchRazorpayPayment({
        credentials:{keyId,keySecret,mode},paymentId:refund.payment_id,
      });
      if(providerPayment.order_id.length===0||providerPayment.currency!=="INR"||
        !["captured","refunded"].includes(providerPayment.status)){
        return NextResponse.json({error:"The provider payment is not in a refundable state."},{status:409});
      }
      const {data:attempt,error:attemptError}=await service.from("billing_payment_attempts")
        .select("billing_order_id,amount_inr,currency,provider_mode")
        .eq("razorpay_order_id",providerPayment.order_id).maybeSingle();
      if(attemptError)return NextResponse.json({error:"Refund reconciliation is temporarily unavailable."},{status:503});
      if(!attempt||attempt.amount_inr*100!==providerPayment.amount||attempt.currency!=="INR"){
        return NextResponse.json({error:"Refund payment is not linked to a recognised billing attempt."},{status:404});
      }
      if(attempt.provider_mode!==mode){
        return NextResponse.json({error:"Refund webhook mode does not match the original payment attempt. Manual reconciliation is required."},{status:409});
      }
      const {data:order,error:orderError}=await service.from("billing_orders")
        .select("id,owner_id,amount_due_inr,status,razorpay_payment_id")
        .eq("id",attempt.billing_order_id).maybeSingle();
      if(orderError)return NextResponse.json({error:"Refund reconciliation is temporarily unavailable."},{status:503});
      if(!order)return NextResponse.json({error:"Refund payment is not recognised."},{status:404});
      const {data:requestRow,error:requestError}=await service.from("billing_refund_requests")
        .select("id,owner_id,amount_inr,status")
        .eq("billing_order_id",order.id).maybeSingle();
      if(requestError)return NextResponse.json({error:"Refund reconciliation is temporarily unavailable."},{status:503});

      const verified=await fetchRazorpayRefund({
        credentials:{keyId,keySecret,mode},paymentId:refund.payment_id,refundId:refund.id,
      });
      if(verified.status!=="processed"||verified.payment_id!==refund.payment_id||
        verified.amount!==refund.amount||verified.currency!=="INR"){
        return NextResponse.json({error:"Razorpay refund verification did not match the webhook."},{status:409});
      }

      let approvedRequestCompleted=false;
      if(requestRow&&requestRow.owner_id===order.owner_id&&
        requestRow.amount_inr===order.amount_due_inr&&refund.amount===requestRow.amount_inr*100&&
        (requestRow.status==="approved"||requestRow.status==="completed")){
        const {data:approvalAudit,error:approvalAuditError}=await service.from("owner_audit_logs")
          .select("actor_id")
          .eq("action","billing_refund.approved")
          .eq("target_type","billing_refund_request")
          .eq("target_id",requestRow.id)
          .maybeSingle();
        if(!approvalAuditError&&approvalAudit&&typeof approvalAudit.actor_id==="string"){
          const {data,error}=await service.rpc("complete_billing_refund",{
            p_refund_request_id:requestRow.id,
            p_refund_reference:verified.id,
            p_amount_paise:verified.amount,
            p_actor_id:approvalAudit.actor_id,
          });
          approvedRequestCompleted=!error&&data===true;
        }
      }

      // A provider-confirmed full refund must revoke the matching entitlement even
      // when it was initiated outside the customer refund-request workflow.
      // The database records unmatched/partial refunds for manual review.
      const {data:disposition,error:refundEventError}=await service.rpc("record_provider_refund_event",{
        p_refund_id:verified.id,
        p_payment_id:verified.payment_id,
        p_razorpay_order_id:providerPayment.order_id,
        p_amount_paise:verified.amount,
        p_currency:verified.currency,
        p_approved_in_app:approvedRequestCompleted,
      });
      if(refundEventError||!["reconciled","manual_review_required"].includes(String(disposition))){
        return NextResponse.json({error:"Refund reconciliation is temporarily unavailable."},{status:503});
      }
      const reconciled=disposition==="reconciled";
      return NextResponse.json({
        received:true,
        reconciled,
        manualReviewRequired:!reconciled,
        ...(approvedRequestCompleted?{refundRequestCompleted:true}:{}),
        disposition,
      },{status:200,headers:{"Cache-Control":"no-store"}});
    }catch{
      return NextResponse.json({error:"Refund reconciliation is temporarily unavailable."},{status:503});
    }
  }
  if(root.event!=="payment.captured")return NextResponse.json({received:true,ignored:true},{status:200});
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
    const [providerOrder,providerPayments]=await Promise.all([
      fetchRazorpayOrder({credentials:{keyId,keySecret,mode},orderId:captured.order_id}),
      fetchRazorpayOrderPayments({credentials:{keyId,keySecret,mode},orderId:captured.order_id}),
    ]);
    if(providerOrder.status!=="paid"||providerOrder.amount!==captured.amount||providerOrder.currency!=="INR"){
      return NextResponse.json({error:"Captured payment does not match the Razorpay order."},{status:409});
    }
    const providerPayment=providerPayments.find((payment)=>payment.id===captured.id&&payment.order_id===captured.order_id);
    if(!providerPayment){
      return NextResponse.json({error:"The provider payment is not yet available for verification. Retry webhook delivery shortly."},{status:503});
    }
    if(providerPayment.status==="refunded"){
      return NextResponse.json({received:true,reconciled:false,manualReviewRequired:true,disposition:"refund_already_processed"},{status:200,headers:{"Cache-Control":"no-store"}});
    }
    if(providerPayment.status!=="captured"||providerPayment.amount!==captured.amount||providerPayment.currency!=="INR"){
      return NextResponse.json({error:"The provider no longer reports this payment as captured. No publishing access was granted."},{status:409,headers:{"Cache-Control":"no-store"}});
    }
    const service=createServiceClient();
    const {data:paymentAttempt,error:paymentAttemptError}=await service.from("billing_payment_attempts")
      .select("provider_mode").eq("razorpay_order_id",captured.order_id).maybeSingle();
    if(paymentAttemptError)return NextResponse.json({error:"Payment attempt mode could not be confirmed."},{status:503});
    if(!paymentAttempt||paymentAttempt.provider_mode!==mode){
      return NextResponse.json({error:"Webhook mode does not match the original payment attempt. No entitlement was granted; manual reconciliation is required."},{status:409});
    }
    const {data,error}=await service.rpc("complete_billing_order",{
      p_razorpay_order_id:captured.order_id,
      p_razorpay_payment_id:captured.id,
      p_amount_paise:captured.amount,
      p_currency:captured.currency,
    });
    const completion=Array.isArray(data)?data[0] as Record<string,unknown>|undefined:undefined;
    if(error||!completion||!["fulfilled","already_fulfilled","duplicate_capture","refund_review_required"].includes(String(completion.disposition))){
      return NextResponse.json({error:"Payment fulfilment is temporarily unavailable."},{status:503});
    }
    if(completion.disposition==="duplicate_capture"||completion.disposition==="refund_review_required"){
      return NextResponse.json({received:true,reconciled:false,manualReviewRequired:true,disposition:completion.disposition},{status:200,headers:{"Cache-Control":"no-store"}});
    }
    if(typeof completion.site_id!=="string"){
      return NextResponse.json({error:"Payment was recorded, but publication recovery is pending."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
    const {data:publicationRows,error:publicationError}=await service.rpc("publish_paid_site_snapshot",{
      p_site_id:completion.site_id,
    });
    const publication=Array.isArray(publicationRows)?publicationRows[0] as Record<string,unknown>|undefined:undefined;
    if(publicationError||!publication||!["published","already_published"].includes(String(publication.disposition))){
      return NextResponse.json({error:"Payment was confirmed. Website publication is being retried; do not pay again."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
    return NextResponse.json({
      received:true,reconciled:true,
      publicationStatus:publication.disposition,
      publicationVersion:typeof publication.publication_version==="number"?publication.publication_version:null,
    },{status:200,headers:{"Cache-Control":"no-store"}});
  }catch{
    return NextResponse.json({error:"Payment fulfilment is temporarily unavailable."},{status:503});
  }
}
