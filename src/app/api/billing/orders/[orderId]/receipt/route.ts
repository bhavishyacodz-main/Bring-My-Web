import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const escapeHtml=(value:unknown)=>String(value??"").replace(/[&<>"']/g,(character)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]??character));
const money=(value:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(value);
const templates:Record<string,string>={
  tpl_biostudio_v1:"BioStudio",
  tpl_skillbridge_education_v1:"SkillBridge Education",
  tpl_gym_membership_manager_v1:"Gym Membership Manager",
  tpl_rentanything_auto_v1:"RentAnything",
};

export async function GET(_request:Request,context:{params:Promise<{orderId:string}>}){
  const {orderId}=await context.params;
  if(!UUID.test(orderId))return NextResponse.json({error:"The receipt reference is invalid."},{status:400});
  const supabase=await createClient();
  const {data:auth,error:authError}=await supabase.auth.getUser();
  if(authError||!auth.user)return NextResponse.json({error:"Authentication required."},{status:401});
  const {data:order,error}=await supabase.from("billing_orders")
    .select("id,owner_id,site_id,site_name_snapshot,site_name_snapshot_source,template_id,duration_days,base_price_inr,discount_percent,amount_due_inr,currency,status,razorpay_payment_id,created_at,paid_at")
    .eq("id",orderId).eq("owner_id",auth.user.id).maybeSingle();
  if(error)return NextResponse.json({error:"The purchase receipt is temporarily unavailable."},{status:503});
  if(!order)return NextResponse.json({error:"The purchase record was not found."},{status:404});
  if(!["paid","refunded"].includes(order.status)||!order.paid_at||!order.razorpay_payment_id){
    return NextResponse.json({error:"A receipt is available only after a payment has been verified."},{status:409});
  }
  let attempts:Array<{provider_mode:string;created_at:string}>=[];
  let attemptError:unknown=null;
  try{
    const service=createServiceClient();
    const result=await service.from("billing_payment_attempts")
      .select("provider_mode,created_at")
      .eq("billing_order_id",order.id)
      .order("created_at",{ascending:false});
    if(result.error)attemptError=result.error;
    else if(Array.isArray(result.data))attempts=result.data;
    else attemptError=new Error("Payment mode history returned an invalid response.");
  }catch{
    attemptError=new Error("Payment mode history is unavailable.");
  }
  const modes=[...new Set(attempts.map((item)=>item.provider_mode).filter((mode)=>mode==="test"||mode==="live"))];
  const providerMode=attemptError||attempts.some((item)=>item.provider_mode==="unknown")
    ?"Not recorded"
    :modes.length===1?(modes[0]==="test"?"Test Mode":"Live Mode"):modes.length>1?"Mixed provider modes":"Not recorded";
  const base=Number(order.base_price_inr);
  const total=Number(order.amount_due_inr);
  const discount=base-total;
  if(!Number.isSafeInteger(base)||!Number.isSafeInteger(total)||base<1||total<1||total>base||order.currency!=="INR"){
    return NextResponse.json({error:"The stored purchase amount could not be verified."},{status:503});
  }
  const paidDate=new Date(order.paid_at);
  if(!Number.isFinite(paidDate.getTime()))return NextResponse.json({error:"The payment confirmation date is unavailable."},{status:503});
  const {data:entitlement,error:entitlementError}=await supabase.from("site_publish_entitlements")
    .select("starts_at,expires_at")
    .eq("owner_id",auth.user.id)
    .eq("payment_reference",order.razorpay_payment_id)
    .maybeSingle();
  const accessStart=!entitlementError&&entitlement&&typeof entitlement.starts_at==="string"?entitlement.starts_at:"Not recorded";
  const accessEnd=!entitlementError&&entitlement&&typeof entitlement.expires_at==="string"?entitlement.expires_at:"Not recorded";
  const receipt=order.id;
  const rows=[
    ["Receipt reference",receipt],
    ["Website",order.site_name_snapshot||"Website"],
    ["Website identity source",order.site_name_snapshot_source==="purchase"?"Captured at purchase":"Recovered from the website record during migration"],
    ["Template",templates[order.template_id]??"BringMyWeb website"],
    ["Purchased duration",String(order.duration_days)+" days"],
    ["Access starts",accessStart==="Not recorded"?accessStart:new Date(accessStart).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"})+" IST"],
    ["Access expires",accessEnd==="Not recorded"?accessEnd:new Date(accessEnd).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"})+" IST"],
    ["Payment date",paidDate.toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"})+" IST"],
    ["Payment provider","Razorpay"],
    ["Provider mode",providerMode],
    ["Payment reference",order.razorpay_payment_id],
    ["Order reference",order.id],
    ["Payment status",order.status==="refunded"?"Refunded":"Payment confirmed"],
  ];
  const detailRows=rows.map(([label,value])=>"<tr><th>"+escapeHtml(label)+"</th><td>"+escapeHtml(value)+"</td></tr>").join("");
  const html="<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>BringMyWeb payment receipt</title><style>body{font-family:Arial,sans-serif;color:#172033;background:#f5f6fa;margin:0;padding:24px}.receipt{max-width:720px;margin:24px auto;background:#fff;border:1px solid #dfe3ec;border-radius:16px;padding:32px}h1{margin:0 0 6px;font-size:26px}.muted{color:#596579}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{text-align:left;padding:12px 8px;border-bottom:1px solid #e7eaf0;vertical-align:top}th{width:42%;color:#596579;font-weight:600}.total{display:flex;justify-content:space-between;align-items:center;padding:18px 0;border-top:2px solid #172033;font-size:20px;font-weight:700}.notice{font-size:12px;color:#596579;line-height:1.6}.print{display:inline-block;margin:0 0 20px;padding:10px 14px;background:#4f46e5;color:white;text-decoration:none;border-radius:8px}@media print{body{background:#fff;padding:0}.receipt{margin:0;border:0;max-width:none}.print{display:none}}</style></head><body><main class=\"receipt\"><a class=\"print\" href=\"#\" onclick=\"window.print();return false\">Print / Save as PDF</a><p class=\"muted\">BRINGMYWEB</p><h1>Payment receipt</h1><p class=\"muted\">Generated from a verified BringMyWeb purchase record.</p><table><tbody>"+detailRows+"</tbody></table><div class=\"total\"><span>Total paid</span><span>"+escapeHtml(money(total))+"</span></div><p>Plan amount: "+escapeHtml(money(base))+"</p><p>Discount: "+escapeHtml(money(discount))+"</p><p class=\"notice\">This is a payment receipt, not a GST tax invoice. No automatic renewal is implied by this receipt. Keep this document with your purchase records.</p></main></body></html>";
  return new Response(html,{status:200,headers:{
    "Content-Type":"text/html; charset=utf-8",
    "Content-Disposition":'attachment; filename="bringmyweb-receipt-'+order.id+'.html"',
    "Cache-Control":"private,no-store",
    "X-Content-Type-Options":"nosniff",
  }});
}
