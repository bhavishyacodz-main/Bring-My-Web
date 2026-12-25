import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
export const dynamic = "force-dynamic";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE=/^\+[1-9][0-9]{7,14}$/;
const normalizePhone=(value:string)=>{const trimmed=value.trim();const digits=trimmed.replace(/\D/g,"");return trimmed.startsWith("+91")&&digits.length===13&&digits.startsWith("910")?"+91"+digits.slice(3):trimmed;};
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request:Request,context:{params:Promise<{siteId:string}>}) {
  if(!isSameOriginRequest(request)) return json({error:"This request origin is not allowed."},403);
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??"")) return json({error:"A JSON request is required."},415);
  const {siteId}=await context.params;if(!UUID.test(siteId)) return json({error:"The registration link is invalid."},400);
  const bounded=await readBoundedRequestText(request,4096);if(!bounded.ok)return json({error:"A valid registration request is required."},bounded.status);
  let parsed:unknown;try{parsed=JSON.parse(bounded.text);}catch{return json({error:"A valid registration request is required."},400);}
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return json({error:"The registration details are invalid."},400);
  const body=parsed as Record<string,unknown>;
  if(Object.keys(body).some(k=>!["name","whatsapp","email","location","whatsappConsent"].includes(k))||
    typeof body.name!=="string"||body.name.trim().length<2||body.name.length>100||
    typeof body.whatsapp!=="string"||body.whatsapp.length<9||body.whatsapp.length>16||!PHONE.test(normalizePhone(body.whatsapp))||
    typeof body.email!=="string"||body.email.trim().length>254||!EMAIL.test(body.email.trim())||
    typeof body.location!=="string"||body.location.trim().length<2||body.location.length>160||typeof body.whatsappConsent!=="boolean")
    return json({error:"Complete all four required fields. WhatsApp reminders are optional."},400);
  const supabase=await createClient();
  const {data,error}=await supabase.rpc("gym_public_register_member",{p_site_id:siteId,p_name:body.name.trim(),
    p_whatsapp:normalizePhone(body.whatsapp),p_email:body.email.trim().toLowerCase(),p_location:body.location.trim(),p_whatsapp_consent:body.whatsappConsent});
  if(error){if(error.code==="P0002")return json({error:"This gym is not accepting registrations right now."},404);
    if(error.code==="22023")return json({error:"Check the registration details and try again."},400);
    return json({error:"Your details could not be submitted. Please try again."},503);}
  const outcome=Array.isArray(data)?data[0]:data;
  if(!outcome||typeof outcome!=="object"||typeof outcome.ok!=="boolean"||typeof outcome.code!=="string")
    return json({error:"Registration could not be confirmed. Please check with the gym before submitting again."},503);
  if(outcome.code==="REGISTRATION_LIMIT_REACHED")return json({error:"Too many registration attempts. Please try again tomorrow."},429);
  if(outcome.code==="DAILY_REGISTRATION_LIMIT_REACHED")return json({error:"Registration is temporarily full for today. Please contact the gym."},429);
  // Keep duplicate responses indistinguishable from successful registration.
  if(outcome.code==="ALREADY_REGISTERED"||outcome.code==="REGISTERED")
    return json({ok:true,message:"If these details are eligible, the gym team can follow up. If you have already registered, no further action is needed."},202);
  return json({error:"Registration could not be confirmed. Please try again later."},503);
}
