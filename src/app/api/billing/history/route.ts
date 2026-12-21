import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic="force-dynamic";

export async function GET(){
  const supabase=await createClient();
  const {data:auth,error:authError}=await supabase.auth.getUser();
  if(authError||!auth.user)return NextResponse.json({error:"Authentication required."},{status:401});
  const {data,error}=await supabase.from("billing_orders")
    .select("id,site_id,template_id,duration_days,base_price_inr,discount_percent,amount_due_inr,currency,status,razorpay_payment_id,created_at,paid_at,failure_code")
    .eq("owner_id",auth.user.id).order("created_at",{ascending:false}).limit(100);
  if(error)return NextResponse.json({error:"Payment history is temporarily unavailable."},{status:503});
  return NextResponse.json({orders:data??[]},{headers:{"Cache-Control":"private,no-store"}});
}
