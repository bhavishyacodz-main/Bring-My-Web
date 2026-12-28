import { redirect } from "next/navigation";
import { requireOwnerUser } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { createClient } from "@/lib/supabase/server";
import { AffiliateDashboard } from "@/features/affiliate/dashboard";

export const metadata = { title:"Affiliate payouts", robots:{index:false,follow:false} };

export default async function AffiliatePayouts({searchParams}:{searchParams:Promise<{page?:string}>}) {
  const user = await requireOwnerUser();
  if (!await hasOwnerStepUp(await createClient())) redirect("/dashboard/owner");
  return <AffiliateDashboard actor={user.id} page={(await searchParams).page} owner/>;
}
