import "@/features/billing/commerce.css";
import Link from "next/link";
import { OwnerMfaGate } from "@/features/billing/owner-mfa-gate";
import { requireOwnerUser } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { createClient } from "@/lib/supabase/server";
import { AffiliateDashboard } from "@/features/affiliate/dashboard";

export const metadata = { title:"Affiliate payouts", robots:{index:false,follow:false} };

export default async function AffiliatePayouts({searchParams}:{searchParams:Promise<{page?:string}>}) {
  const user = await requireOwnerUser("/dashboard/owner/affiliates");
  if (!await hasOwnerStepUp(await createClient())) {
    return <main className="owner-console">
      <Link href="/dashboard">← My Sites</Link>
      <h1>Affiliate payouts</h1>
      <OwnerMfaGate />
    </main>;
  }
  return <AffiliateDashboard actor={user.id} page={(await searchParams).page} owner/>;
}
