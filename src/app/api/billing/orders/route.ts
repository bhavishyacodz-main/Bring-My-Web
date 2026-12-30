import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { createRazorpayOrder, fetchRazorpayOrder, fetchRazorpayOrderPayments, fetchRazorpayOrdersByReceipt, isRazorpayKeyId } from "@/server/billing/razorpay";
import { getSitePublicationReadiness } from "@/server/sites/publication-readiness";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function readBoundedJson(request: Request): Promise<unknown | null> {
  if (!request.body) return null;
  const reader=request.body.getReader();
  const chunks:Uint8Array[]=[];
  let total=0;
  try {
    while(true){
      const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;if(total>4096){await reader.cancel();throw new RangeError("BODY_TOO_LARGE");}
      chunks.push(value);
    }
  } catch (cause) { if (cause instanceof RangeError) throw cause; return null; }
  finally { reader.releaseLock(); }
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;}catch{return null;}
}

export async function POST(request: Request) {
  if(!isSameOriginRequest(request)) return NextResponse.json({error:"This request origin is not allowed."},{status:403});
  const supabase=await createClient();
  const {data:auth,error:authError}=await supabase.auth.getUser();
  if(authError||!auth.user) return NextResponse.json({error:"Authentication required."},{status:401});
  const length=request.headers.get("content-length");
  if(length&&(!/^\d+$/.test(length)||Number(length)>4096)) return NextResponse.json({error:"The request is too large."},{status:413});
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")?.trim() ?? "")) {
    return NextResponse.json({error:"A JSON request is required."},{status:415});
  }
  let body: unknown | null;
  try { body = await readBoundedJson(request); }
  catch (cause) { if (cause instanceof RangeError) return NextResponse.json({error:"The request is too large."},{status:413}); return NextResponse.json({error:"The billing request is invalid."},{status:400}); }
  if(!body||typeof body!=="object"||Array.isArray(body)) return NextResponse.json({error:"The billing request is invalid."},{status:400});
  const payload=body as Record<string,unknown>;
  if(Object.keys(payload).some((key)=>!["siteId","durationDays","requestKey"].includes(key))||
    typeof payload.siteId!=="string"||!UUID.test(payload.siteId)||
    typeof payload.requestKey!=="string"||!UUID.test(payload.requestKey)||
    typeof payload.durationDays!=="number"||![3, 7, 15, 30, 90, 180, 365].includes(payload.durationDays)) {
    return NextResponse.json({error:"Choose a valid website and publishing duration."},{status:400});
  }

  const configuredMode=process.env.RAZORPAY_MODE??"test";
  if(configuredMode!=="test"&&configuredMode!=="live"){
    return NextResponse.json({error:"Razorpay payment mode is invalid."},{status:503});
  }
  const mode=configuredMode;
  const keyId=process.env.RAZORPAY_KEY_ID;
  const keySecret=process.env.RAZORPAY_KEY_SECRET;
  const webhookSecret=process.env.RAZORPAY_WEBHOOK_SECRET;
  if(!isRazorpayKeyId(keyId,mode)||typeof keySecret!=="string"||keySecret.length===0||keySecret.trim()!==keySecret||
    typeof webhookSecret!=="string"||webhookSecret.length===0||webhookSecret.trim()!==webhookSecret){
    return NextResponse.json({error:`Razorpay ${mode==="live"?"Live":"Test"} Mode checkout and webhook credentials are not configured correctly.`},{status:503});
  }
  if(mode==="live"&&process.env.BILLING_LIVE_COMMERCIAL_APPROVED!=="true"){
    return NextResponse.json({error:"Live checkout is disabled until customer policies, merchant identity and support details are approved by the authorised merchant."},{status:503,headers:{"Cache-Control":"no-store"}});
  }

  let checkoutStage = "publication_readiness";
  try {
    // Always preflight the saved draft before returning a payable provider order.
    // Payment verification is a separate endpoint and remains available even if
    // the customer edits or removes media after a payment has already been submitted.
    const readiness=await getSitePublicationReadiness(auth.user.id,payload.siteId);
    if(!readiness){
      return NextResponse.json({error:"This website is unavailable. Select one of your own saved websites."},{status:404});
    }
    // The paid-order trigger publishes the saved revision for every template,
    // including Gym and renewals. Fail before opening a payable order if that
    // transaction would be blocked by missing media or a missing contract.
    if(!readiness.checks.savedDraftValid||!readiness.checks.mediaReferencesValid||!readiness.checks.publicationSchemaAvailable){
      return NextResponse.json({
        error:"This website is not ready for publishing checkout. Fix the listed issues before paying.",
        blockers:readiness.blockers.filter((_,index)=>readiness.blockerCodes?.[index]!=="PUBLISHING_ENTITLEMENT_REQUIRED"),
      },{status:409,headers:{"Cache-Control":"no-store"}});
    }
    // Check the durable payment-attempt ledger before creating a local billing order.
    // If its migration is missing, fail without leaving another pending checkout behind.
    checkoutStage = "payment_attempt_schema";
    const service = createServiceClient();
    const {error:attemptSchemaError}=await service.from("billing_payment_attempts").select("id").limit(1);
    if(attemptSchemaError){
      console.error("[billing.checkout] payment-attempt schema is unavailable",{
        stage:checkoutStage,
        errorCode:typeof attemptSchemaError.code==="string"?attemptSchemaError.code:"UNKNOWN",
      });
      return NextResponse.json({
        error:"Payment reconciliation is not ready because the required billing database migration is not available. No new checkout was created. Ask the site administrator to apply the committed billing migrations before retrying.",
      },{status:503,headers:{"Cache-Control":"no-store"}});
    }
    const {data:commercialSchemaReady,error:commercialSchemaError}=await service.rpc("billing_commercial_schema_status_v2");
    if(commercialSchemaError||commercialSchemaReady!==true){
      console.error("[billing.checkout] commercial billing schema contract is unavailable",{
        stage:"commercial_schema_contract",
        errorCode:typeof commercialSchemaError?.code==="string"?commercialSchemaError.code:"CONTRACT_NOT_READY",
      });
      return NextResponse.json({
        error:"The billing database is not fully ready for checkout. No new payment order was created. Please contact support before retrying.",
      },{status:503,headers:{"Cache-Control":"no-store"}});
    }
    const {data:billingCentreSchemaReady,error:billingCentreSchemaError}=await service.rpc("billing_centre_schema_status_v1");
    if(billingCentreSchemaError||billingCentreSchemaReady!==true){
      console.error("[billing.checkout] Billing Centre schema contract is unavailable",{
        stage:"billing_centre_schema_contract",
        errorCode:typeof billingCentreSchemaError?.code==="string"?billingCentreSchemaError.code:"CONTRACT_NOT_READY",
      });
      return NextResponse.json({
        error:"Billing Centre history and receipt migrations are not ready. No new payment order was created. Ask the site administrator to apply the committed Billing Centre migration before retrying.",
      },{status:503,headers:{"Cache-Control":"no-store"}});
    }
    checkoutStage = "billing_order_create";
    const {data,error}=await supabase.rpc("create_billing_order",{
      p_site_id:payload.siteId,
      p_duration_days:payload.durationDays,
      p_request_key:payload.requestKey,
    });
    if(error){
      // A different-duration pending checkout is an expected safety conflict,
      // not an application failure. Keep it out of error logs while preserving
      // the 409 response that prevents a second payable provider order.
      if(error.code==="P0001"){
        return NextResponse.json({error:"A different publishing duration already has a pending checkout for this website. Razorpay's supported Orders API does not provide a cancellation operation, so starting another duration could leave two payable orders. Finish the existing checkout or contact support for manual reconciliation before switching."},{status:409,headers:{"Cache-Control":"no-store"}});
      }
      console.error("[billing.checkout] billing order RPC failed",{
        stage:"billing_order_create",
        errorCode:typeof error.code==="string"?error.code:"UNKNOWN",
      });
      const status=error.code==="P0002"?404:error.code==="22023"?400:error.code==="42501"?401:503;
      return NextResponse.json({error:"We could not prepare this publishing order. Please refresh and try again."},{status,headers:{"Cache-Control":"no-store"}});
    }
    const order=Array.isArray(data)?data[0]:null;
    if(!order||typeof order.order_id!=="string"||typeof order.amount_due_inr!=="number"||typeof order.base_price_inr!=="number"||!Number.isSafeInteger(order.amount_due_inr)||!Number.isSafeInteger(order.base_price_inr)) {
      return NextResponse.json({error:"The billing order could not be confirmed."},{status:503});
    }
    // Reconcile every historical provider order before exposing another payable checkout.
    // A previous order may have been rotated locally after failed attempts; its provider
    // reference remains authoritative for delayed captures.
    checkoutStage = "payment_attempt_history";
    const {data:attempts,error:attemptsError}=await service.from("billing_payment_attempts")
      .select("razorpay_order_id,amount_inr,currency,provider_mode")
      .eq("billing_order_id",order.order_id);
    if(attemptsError||!Array.isArray(attempts)){
      console.error("[billing.checkout] payment attempt history query failed",{
        stage:"payment_attempt_history",
        errorCode:typeof attemptsError?.code==="string"?attemptsError.code:"UNKNOWN",
      });
      return NextResponse.json({error:"Previous payment attempts could not be checked. Do not pay again until status is confirmed."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
    if(typeof order.razorpay_order_id==="string"&&!attempts.some((attempt)=>attempt.razorpay_order_id===order.razorpay_order_id)){
      return NextResponse.json({error:"The active provider reference is missing from durable payment history. Do not pay again; manual reconciliation is required."},{status:409,headers:{"Cache-Control":"no-store"}});
    }
    let activeProviderRetryable=false;
    let activeProviderRetryableAttempts=0;
    let historicalCaptureDetected=false;
    let historicalFulfilledPaymentId:string|null=null;
    let historicalDuplicateCaptureDetected=false;
    let historicalPaidWithoutCapture=false;
    const historicalReusableProviderOrders:Array<{orderId:string;status:"created"|"attempted";attempts:number}>=[];
    const attemptReceiptCount=attempts.length;
    for(const attempt of attempts){
      if(typeof attempt.razorpay_order_id!=="string"||!/^order_[A-Za-z0-9]{8,40}$/.test(attempt.razorpay_order_id)||
        attempt.amount_inr!==order.amount_due_inr||attempt.currency!=="INR"||attempt.provider_mode!==mode){
        return NextResponse.json({error:"A previous payment reference or its recorded Test/Live mode does not match this checkout. Do not pay again; support reconciliation is required."},{status:409,headers:{"Cache-Control":"no-store"}});
      }
    }
    // Bound provider concurrency while avoiding serial order/payment round trips.
    // All attempts are fetched before any captured-payment result is returned.
    const providerHistory = new Map<string,{
      order:Awaited<ReturnType<typeof fetchRazorpayOrder>>;
      payments:Awaited<ReturnType<typeof fetchRazorpayOrderPayments>>;
    }>();
    for(let offset=0;offset<attempts.length;offset+=4){
      const batch=await Promise.all(attempts.slice(offset,offset+4).map(async attempt=>{
        const orderId=attempt.razorpay_order_id as string;
        const [providerOrder,payments]=await Promise.all([
          fetchRazorpayOrder({credentials:{keyId,keySecret,mode},orderId}),
          fetchRazorpayOrderPayments({credentials:{keyId,keySecret,mode},orderId}),
        ]);
        return {orderId,providerOrder,payments};
      }));
      for(const item of batch)providerHistory.set(item.orderId,{order:item.providerOrder,payments:item.payments});
    }
    for(const attempt of attempts){
      const history=providerHistory.get(attempt.razorpay_order_id as string);
      if(!history)return NextResponse.json({error:"A previous payment attempt could not be checked. Do not pay again."},{status:503,headers:{"Cache-Control":"no-store"}});
      const historicalOrder=history.order;
      const historicalPayments=history.payments;
      checkoutStage = "historical_provider_reconciliation";
      if(historicalOrder.id!==attempt.razorpay_order_id||historicalOrder.amount!==attempt.amount_inr*100||historicalOrder.currency!=="INR"){
        return NextResponse.json({error:"A provider order does not match the stored purchase amount. Do not pay again; manual reconciliation is required."},{status:409,headers:{"Cache-Control":"no-store"}});
      }
      const capturedPayments=historicalPayments.filter((payment)=>payment.order_id===attempt.razorpay_order_id&&payment.status==="captured");
      if(capturedPayments.length>0){
        if(historicalOrder.status!=="paid"||historicalOrder.amount!==order.amount_due_inr*100||historicalOrder.currency!=="INR"||
          capturedPayments.some((payment)=>payment.amount!==order.amount_due_inr*100||payment.currency!=="INR")){
          return NextResponse.json({error:"A captured payment does not match the purchase snapshot. Do not pay again; manual reconciliation is required."},{status:409,headers:{"Cache-Control":"no-store"}});
        }
        historicalCaptureDetected=true;
        for(const payment of capturedPayments){
          const {data:reconciled,error:reconcileError}=await service.rpc("complete_billing_order",{
            p_razorpay_order_id:attempt.razorpay_order_id,
            p_razorpay_payment_id:payment.id,
            p_amount_paise:payment.amount,
            p_currency:payment.currency,
          });
          const result=Array.isArray(reconciled)?reconciled[0] as Record<string,unknown>|undefined:undefined;
          if(reconcileError||!result||!["fulfilled","already_fulfilled","duplicate_capture","refund_review_required"].includes(String(result.disposition))){
            return NextResponse.json({error:"A captured payment is still being reconciled. Do not pay again."},{status:503,headers:{"Cache-Control":"no-store"}});
          }
          if(result.disposition==="duplicate_capture"||result.disposition==="refund_review_required"){
            historicalDuplicateCaptureDetected=true;
          }else{
            historicalFulfilledPaymentId=payment.id;
          }
        }
        continue;
      }
      const noPaymentAttempts=historicalOrder.attempts===0&&historicalPayments.length===0;
      const allAttemptsFailed=historicalOrder.attempts>0&&historicalPayments.length===historicalOrder.attempts&&
        historicalOrder.amount===attempt.amount_inr*100&&historicalOrder.currency==="INR"&&
        historicalPayments.every(payment=>payment.status==="failed"&&payment.amount===attempt.amount_inr*100&&payment.currency==="INR");
      if(historicalOrder.status==="attempted"){
        if(!allAttemptsFailed){
          return NextResponse.json({error:"A previous payment attempt is still unresolved. Do not start another payment until its final status is confirmed."},{status:409,headers:{"Cache-Control":"no-store"}});
        }
        if(attempt.razorpay_order_id===order.razorpay_order_id){
          activeProviderRetryable=true;
          activeProviderRetryableAttempts=historicalOrder.attempts;
        }else{
          historicalReusableProviderOrders.push({orderId:attempt.razorpay_order_id,status:"attempted",attempts:historicalOrder.attempts});
        }
      }else if(historicalOrder.status==="created"){
        if(!noPaymentAttempts){
          return NextResponse.json({error:"The provider order has inconsistent attempt history. Do not pay again until it is reconciled."},{status:409,headers:{"Cache-Control":"no-store"}});
        }
        if(attempt.razorpay_order_id!==order.razorpay_order_id){
          historicalReusableProviderOrders.push({orderId:attempt.razorpay_order_id,status:"created",attempts:0});
        }
      }else if(historicalOrder.status==="paid"){
        historicalPaidWithoutCapture=true;
      }else{
        return NextResponse.json({error:"A previous provider order has an unknown status. Do not pay again until it is reconciled."},{status:409,headers:{"Cache-Control":"no-store"}});
      }
    }

    if(historicalCaptureDetected){
      if(historicalFulfilledPaymentId){
        let publicationRows: unknown = null;
        let publicationError: unknown = null;
        try {
          const publicationResult = await service.rpc("publish_paid_site_snapshot",{p_site_id:order.site_id});
          publicationRows = publicationResult?.data;
          publicationError = publicationResult?.error;
        } catch {
          publicationError = new Error("Paid-site publication is temporarily unavailable.");
        }
        const publication=Array.isArray(publicationRows)?publicationRows[0] as Record<string,unknown>|undefined:undefined;
        if(publicationError||!publication||!["published","already_published"].includes(String(publication.disposition))){
          return NextResponse.json({status:"paid",orderId:order.order_id,siteId:order.site_id,amountInr:order.amount_due_inr,currency:"INR",paymentId:historicalFulfilledPaymentId,publicationStatus:"pending",manualReviewRequired:historicalDuplicateCaptureDetected},{status:200,headers:{"Cache-Control":"no-store"}});
        }
        return NextResponse.json({
          status:"paid",orderId:order.order_id,siteId:order.site_id,amountInr:order.amount_due_inr,
          currency:"INR",paymentId:historicalFulfilledPaymentId,publicationStatus:publication.disposition,
          publicationVersion:typeof publication.publication_version==="number"?publication.publication_version:null,
          manualReviewRequired:historicalDuplicateCaptureDetected,
        },{status:200,headers:{"Cache-Control":"no-store"}});
      }
      return NextResponse.json({
        error:"An additional captured payment was detected and recorded for reconciliation. The original purchase remains protected. Do not pay again.",
        manualReviewRequired:true,
      },{status:409,headers:{"Cache-Control":"no-store"}});
    }
    if(historicalPaidWithoutCapture){
      return NextResponse.json({error:"The payment provider reports a previous order as paid, but capture details are not yet available. Do not pay again."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
    if(historicalReusableProviderOrders.length>0){
      if(order.razorpay_order_id||historicalReusableProviderOrders.length!==1){
        return NextResponse.json({
          error:"More than one earlier Razorpay order may still accept payment. New checkout is paused to prevent duplicate charges; support reconciliation is required.",
          manualReviewRequired:true,
        },{status:409,headers:{"Cache-Control":"no-store"}});
      }
      const reusable=historicalReusableProviderOrders[0];
      const {data:attached,error:attachError}=await service.rpc("attach_razorpay_order",{
        p_order_id:order.order_id,p_razorpay_order_id:reusable.orderId,
      });
      if(attachError||attached!==true){
        return NextResponse.json({error:"The earlier provider order could not be safely restored. New checkout is paused for reconciliation."},{status:503,headers:{"Cache-Control":"no-store"}});
      }
      order.razorpay_order_id=reusable.orderId;
      if(reusable.status==="attempted"){
        activeProviderRetryable=true;
        activeProviderRetryableAttempts=reusable.attempts;
      }
    }

    const attachedProviderOrder=typeof order.razorpay_order_id==="string";
    if(order.status!=="pending"&&!attachedProviderOrder) return NextResponse.json({error:"This payment attempt has expired or is no longer payable. Start a new checkout."},{status:409});

    let razorpayOrderId=typeof order.razorpay_order_id==="string"?order.razorpay_order_id:null;
    let expiresAt=typeof order.expires_at==="string"?order.expires_at:null;
    if(activeProviderRetryable&&razorpayOrderId){
      checkoutStage="failed_provider_attempt_retry";
      const {data:extendedExpiry,error:extensionError}=await service.rpc("extend_billing_checkout_expiry",{
        p_order_id:order.order_id,
        p_expected_razorpay_order_id:razorpayOrderId,
        p_provider_order_status:"attempted",
        p_provider_attempts:activeProviderRetryableAttempts,
        p_all_attempts_failed:true,
      });
      if(extensionError||typeof extendedExpiry!=="string"||!Number.isFinite(Date.parse(extendedExpiry))){
        return NextResponse.json({error:"The failed payment attempt could not be safely retried on its existing provider order. Refresh Billing Centre before trying again."},{status:503,headers:{"Cache-Control":"no-store"}});
      }
      expiresAt=extendedExpiry;
    }
    const localCheckoutExpired=typeof expiresAt==="string"&&Number.isFinite(Date.parse(expiresAt))&&Date.parse(expiresAt)<=Date.now();
    if(razorpayOrderId && (order.status!=="pending" || localCheckoutExpired)){
      const service=createServiceClient();
      checkoutStage = "active_provider_reconciliation";
      const [providerOrder,payments]=await Promise.all([
        fetchRazorpayOrder({credentials:{keyId,keySecret,mode},orderId:razorpayOrderId}),
        fetchRazorpayOrderPayments({credentials:{keyId,keySecret,mode},orderId:razorpayOrderId}),
      ]);
      const orderPayments=payments.filter((payment)=>payment.order_id===razorpayOrderId);
      const captured=orderPayments.find((payment)=>payment.status==="captured"&&payment.currency==="INR"&&payment.amount===order.amount_due_inr*100);
      if(captured&&providerOrder.status==="paid"&&providerOrder.amount===order.amount_due_inr*100&&providerOrder.currency==="INR"){
        const {data:fulfilled,error:fulfilError}=await service.rpc("complete_billing_order",{
          p_razorpay_order_id:razorpayOrderId,p_razorpay_payment_id:captured.id,
          p_amount_paise:captured.amount,p_currency:captured.currency,
        });
        const completion=Array.isArray(fulfilled)?fulfilled[0] as Record<string,unknown>|undefined:undefined;
        if(fulfilError||!completion||!["fulfilled","already_fulfilled","duplicate_capture","refund_review_required"].includes(String(completion.disposition))){
          return NextResponse.json({error:"The captured payment is still being reconciled. Do not pay again; refresh your billing page shortly."},{status:503});
        }
        if(completion.disposition==="duplicate_capture"||completion.disposition==="refund_review_required"){
          return NextResponse.json({
            status:"manual_review",
            orderId:order.order_id,
            siteId:order.site_id,
            error:"An additional captured payment needs manual reconciliation. Your original purchase remains protected. Do not pay again.",
            manualReviewRequired:true,
            duplicateCaptureDetected:completion.disposition==="duplicate_capture",
          },{status:409,headers:{"Cache-Control":"no-store"}});
        }

        // A capture reconciled from an expired checkout is a successful purchase,
        // not a checkout conflict. Return the same authoritative response shape as
        // every other paid-recovery path so the customer never sees a false failure.
        let publicationRows: unknown = null;
        let publicationError: unknown = null;
        try {
          const publicationResult = await service.rpc("publish_paid_site_snapshot",{
            p_site_id:order.site_id,
          });
          publicationRows = publicationResult?.data;
          publicationError = publicationResult?.error;
        } catch {
          publicationError = new Error("Paid-site publication is temporarily unavailable.");
        }
        const publication=Array.isArray(publicationRows)
          ? publicationRows[0] as Record<string,unknown>|undefined
          : undefined;
        const publicationConfirmed=!publicationError&&publication&&
          ["published","already_published"].includes(String(publication.disposition));
        return NextResponse.json({
          status:"paid",
          orderId:order.order_id,
          siteId:order.site_id,
          amountInr:order.amount_due_inr,
          durationDays:order.duration_days,
          currency:order.currency,
          paymentId:captured.id,
          paidAt:typeof completion.paid_at==="string"?completion.paid_at:null,
          publicationStatus:publicationConfirmed?publication.disposition:"pending",
          publicationVersion:typeof publication?.publication_version==="number"?publication.publication_version:null,
        },{status:200,headers:{"Cache-Control":"no-store"}});
      }

      const providerOrderMatchesLocalPrice=providerOrder.amount===order.amount_due_inr*100&&providerOrder.currency==="INR";
      const allRecordedPaymentsFailedAndMatch=orderPayments.every((payment)=>
        payment.status==="failed"&&payment.amount===order.amount_due_inr*100&&payment.currency==="INR");
      const noPaymentAttempts=providerOrder.status==="created"&&providerOrder.attempts===0&&orderPayments.length===0;
      const allAttemptsFailed=providerOrder.status==="attempted"&&providerOrder.attempts>0&&
        orderPayments.length===providerOrder.attempts&&allRecordedPaymentsFailedAndMatch;
      if(localCheckoutExpired&&providerOrderMatchesLocalPrice&&(noPaymentAttempts||allAttemptsFailed)){
        const {data:replacementExpiry,error:replaceError}=await service.rpc("extend_billing_checkout_expiry",{
          p_order_id:order.order_id,
          p_expected_razorpay_order_id:razorpayOrderId,
          p_provider_order_status:providerOrder.status,
          p_provider_attempts:providerOrder.attempts,
          p_all_attempts_failed:true,
        });
        if(replaceError){
          return NextResponse.json({error:"The existing checkout could not be safely extended. Its payment status is being reconciled."},{status:503});
        }
        if(typeof replacementExpiry!=="string"||!Number.isFinite(Date.parse(replacementExpiry))){
          return NextResponse.json({error:"The existing checkout is still active or being reconciled. Please refresh shortly."},{status:409});
        }
        expiresAt=replacementExpiry;
      }else{
        return NextResponse.json({error:"The previous payment is not confirmed as safely retryable. Please refresh your billing page while its status is checked."},{status:409});
      }
    }
    if(!razorpayOrderId){
      const service=createServiceClient();
      checkoutStage = "checkout_claim";
      const {data:claimed,error:claimError}=await service.rpc("claim_billing_order_checkout",{p_order_id:order.order_id});
      if(claimError||claimed!==true){
        return NextResponse.json({error:"Another checkout request is preparing this payment. Please retry shortly."},{status:409});
      }
      const attemptReceipt=order.order_id+(attemptReceiptCount>0?"-"+String(attemptReceiptCount+1):"");
      checkoutStage = "orphan_order_recovery";
      const receiptOrders=await fetchRazorpayOrdersByReceipt({
        credentials:{keyId,keySecret,mode},
        receipt:attemptReceipt,
      });
      if(receiptOrders.length>0){
        const recovered=receiptOrders[0];
        const exactMatch=receiptOrders.length===1&&recovered.receipt===attemptReceipt&&
          recovered.amount===order.amount_due_inr*100&&recovered.currency==="INR"&&
          recovered.notes.billing_order_id===order.order_id&&recovered.notes.site_id===order.site_id;
        if(!exactMatch||!["created","attempted","paid"].includes(recovered.status)){
          return NextResponse.json({
            error:"A Razorpay order already exists for this checkout receipt, but it cannot be safely matched or resumed. Do not pay again; support reconciliation is required.",
            manualReviewRequired:true,
          },{status:409,headers:{"Cache-Control":"no-store"}});
        }
        const {data:recoveredAttached,error:recoveredAttachError}=await service.rpc("attach_razorpay_order",{
          p_order_id:order.order_id,p_razorpay_order_id:recovered.id,
        });
        if(recoveredAttachError||recoveredAttached!==true){
          console.error("[billing.checkout] recovered Razorpay order could not be attached",{
            stage:"provider_order_attach_recovery",
            errorCode:recoveredAttachError?.code ?? "UNKNOWN",
          });
          return NextResponse.json({
            error:"A provider order was found and is being safely reconciled. Do not retry payment until Billing Centre refreshes.",
          },{status:503,headers:{"Cache-Control":"no-store"}});
        }
        razorpayOrderId=recovered.id;
        if(recovered.status==="paid"){
          const recoveredPayments=await fetchRazorpayOrderPayments({credentials:{keyId,keySecret,mode},orderId:recovered.id});
          const captured=recoveredPayments.filter(payment=>payment.order_id===recovered.id&&payment.status==="captured");
          if(captured.length===0||captured.some(payment=>payment.amount!==order.amount_due_inr*100||payment.currency!=="INR")){
            return NextResponse.json({error:"Razorpay reports this recovered order as paid, but its captured payment is not fully confirmed. Do not pay again."},{status:503,headers:{"Cache-Control":"no-store"}});
          }
          let recoveredFulfilledPaymentId:string|null=null;
          let recoveredDuplicateCaptureDetected=false;
          for(const payment of captured){
            const {data:completionRows,error:completionError}=await service.rpc("complete_billing_order",{
              p_razorpay_order_id:recovered.id,p_razorpay_payment_id:payment.id,
              p_amount_paise:payment.amount,p_currency:payment.currency,
            });
            const completion=Array.isArray(completionRows)?completionRows[0] as Record<string,unknown>|undefined:undefined;
            if(completionError||!completion||!["fulfilled","already_fulfilled","duplicate_capture","refund_review_required"].includes(String(completion.disposition))){
              return NextResponse.json({error:"The recovered payment is captured and is still being reconciled. Do not pay again."},{status:503,headers:{"Cache-Control":"no-store"}});
            }
            if(completion.disposition==="duplicate_capture"||completion.disposition==="refund_review_required"){
              recoveredDuplicateCaptureDetected=true;
            }else{
              recoveredFulfilledPaymentId=payment.id;
            }
          }
          if(!recoveredFulfilledPaymentId){
            return NextResponse.json({error:"A recovered captured payment needs manual reconciliation. Do not pay again.",manualReviewRequired:true},{status:409,headers:{"Cache-Control":"no-store"}});
          }
          let publicationRows: unknown = null;
          let publicationError: unknown = null;
          try {
            const publicationResult = await service.rpc("publish_paid_site_snapshot",{p_site_id:order.site_id});
            publicationRows = publicationResult?.data;
            publicationError = publicationResult?.error;
          } catch {
            publicationError = new Error("Paid-site publication is temporarily unavailable.");
          }
          const publication=Array.isArray(publicationRows)?publicationRows[0] as Record<string,unknown>|undefined:undefined;
          const publicationConfirmed=!publicationError&&publication&&["published","already_published"].includes(String(publication.disposition));
          return NextResponse.json({
            status:"paid",orderId:order.order_id,siteId:order.site_id,amountInr:order.amount_due_inr,
            currency:"INR",paymentId:recoveredFulfilledPaymentId,
            publicationStatus:publicationConfirmed?publication.disposition:"pending",
            publicationVersion:typeof publication?.publication_version==="number"?publication.publication_version:null,
            manualReviewRequired:recoveredDuplicateCaptureDetected,
          },{status:200,headers:{"Cache-Control":"no-store"}});
        }
      }else{
        let providerOrder: Awaited<ReturnType<typeof createRazorpayOrder>>;
        try {
          checkoutStage = "razorpay_order_create";
          providerOrder = await createRazorpayOrder({
            credentials:{keyId,keySecret,mode},
            amountInr:order.amount_due_inr,
            receipt:attemptReceipt,
            billingOrderId:order.order_id,
            siteId:order.site_id,
          });
        } catch (cause) {
        const providerError = cause instanceof Error && cause.name === "RazorpayApiError"
          ? cause as Error & {
              status?: unknown;
              providerCode?: unknown;
              providerField?: unknown;
              providerReason?: unknown;
              providerSource?: unknown;
              providerStep?: unknown;
              providerDescription?: unknown;
            }
          : null;
        console.error("[billing.checkout] Razorpay order creation failed", {
          stage: "razorpay_order_create",
          errorName: cause instanceof Error ? cause.name : "UnknownError",
          ...(providerError
            ? {
                providerStatus: typeof providerError.status === "number" && Number.isInteger(providerError.status) ? providerError.status : "UNKNOWN",
                providerCode: typeof providerError.providerCode === "string" && /^[A-Z0-9_]{1,80}$/i.test(providerError.providerCode)
                  ? providerError.providerCode
                  : "UNKNOWN",
                providerField: typeof providerError.providerField === "string" && /^[A-Z0-9_]{1,80}$/i.test(providerError.providerField)
                  ? providerError.providerField
                  : "UNKNOWN",
                providerReason: typeof providerError.providerReason === "string" && /^[A-Z0-9_]{1,80}$/i.test(providerError.providerReason)
                  ? providerError.providerReason
                  : "UNKNOWN",
                providerSource: typeof providerError.providerSource === "string" && /^[A-Z0-9_]{1,80}$/i.test(providerError.providerSource)
                  ? providerError.providerSource
                  : "UNKNOWN",
                providerStep: typeof providerError.providerStep === "string" && /^[A-Z0-9_]{1,80}$/i.test(providerError.providerStep)
                  ? providerError.providerStep
                  : "UNKNOWN",
                ...(typeof providerError.providerDescription === "string"
                  ? { providerDescription: providerError.providerDescription }
                  : {}),
              }
            : {}),
        });
        const receiptConflict=providerError!==null&&(
          providerError.providerField==="receipt"||
          (typeof providerError.providerDescription==="string"&&/receipt/i.test(providerError.providerDescription))
        );
        const definitiveProviderRejection=providerError!==null&&typeof providerError.status==="number"&&
          providerError.status>=400&&providerError.status<500&&providerError.status!==408&&providerError.status!==429&&!receiptConflict;
        if(definitiveProviderRejection){
          const {error:failureRecordError}=await service.rpc("fail_billing_order",{
            p_order_id:order.order_id,
            p_failure_code:"RAZORPAY_ORDER_CREATE_REJECTED",
          });
          if(failureRecordError){
            console.error("[billing.checkout] definitive provider rejection could not be recorded",{
              stage:"billing_order_failure_record",
              billingOrderId:order.order_id,
              errorCode:typeof failureRecordError.code==="string"?failureRecordError.code:"UNKNOWN",
            });
            return NextResponse.json({
              error:"Razorpay rejected this checkout, but the local payment record could not be updated. Do not retry payment yet; refresh Billing Centre after reconciliation.",
              manualReviewRequired:true,
            },{status:503,headers:{"Cache-Control":"no-store"}});
          }
        }
        return NextResponse.json({
          error:definitiveProviderRejection
            ?"Razorpay rejected the checkout request. No payment was taken; review the order details before retrying."
            :"Razorpay's response could not be confirmed. The order is being preserved for safe receipt-based recovery; do not start a separate payment.",
        },{status:definitiveProviderRejection?502:503,headers:{"Cache-Control":"no-store"}});
        }

        razorpayOrderId=providerOrder.id;
        checkoutStage = "provider_order_attach";
        const {data:attached,error:attachError}=await service.rpc("attach_razorpay_order",{
          p_order_id:order.order_id,p_razorpay_order_id:razorpayOrderId,
        });
        if(attachError||attached!==true){
          console.error("[billing.checkout] Razorpay order created but Supabase attachment failed", {
            stage: "supabase_order_attach",
            errorCode: attachError?.code ?? "UNKNOWN",
          });
          // The deterministic receipt is used to recover this provider order on retry.
          return NextResponse.json({
            error:"Razorpay created the order, but the payment record is still syncing. Do not pay again; refresh Billing Centre shortly.",
          },{status:503,headers:{"Cache-Control":"no-store"}});
        }
      }
    }

    if(typeof expiresAt!=="string"||!Number.isFinite(Date.parse(expiresAt))){
      return NextResponse.json({error:"The checkout expiry could not be confirmed. Do not pay again until the order is reviewed."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
    checkoutStage = "provider_mode_snapshot";
    const {data:modeAttempt,error:modeAttemptError}=await service.from("billing_payment_attempts")
      .update({provider_mode:mode})
      .eq("billing_order_id",order.order_id)
      .eq("razorpay_order_id",razorpayOrderId)
      .select("id")
      .maybeSingle();
    if(modeAttemptError||!modeAttempt){
      console.error("[billing.checkout] provider mode snapshot could not be stored",{
        stage:checkoutStage,
        errorCode:modeAttemptError?.code??"ATTEMPT_NOT_FOUND",
      });
      return NextResponse.json({error:"The payment mode could not be recorded safely. Checkout is paused; do not pay again until Billing Centre is refreshed."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
    checkoutStage = "checkout_response";
    return NextResponse.json({
      orderId:order.order_id,
      razorpayOrderId,
      keyId,
      amount:order.amount_due_inr*100,
      basePriceInr:order.base_price_inr,
      currency:"INR",
      discountPercent:order.discount_percent,
      expiresAt,
      customerEmail:auth.user.email??null,
      mode,
    },{status:201,headers:{"Cache-Control":"no-store"}});
  }catch(cause){
    console.error("[billing.checkout] checkout reconciliation failed",{
      stage:checkoutStage,
      errorName:cause instanceof Error?cause.name:"UnknownError",
    });
    return NextResponse.json({error:"Checkout status could not be confirmed. Check Billing Centre before trying again; do not start another payment while the previous status is unknown."},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
