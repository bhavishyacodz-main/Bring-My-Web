import "@/features/billing/commerce.css";
import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { requireOwnerUser } from "@/server/auth/require-owner";
import { OwnerRefundConsole } from "@/features/billing/owner-refund-console";
import { OwnerPricingConsole } from "@/features/billing/owner-pricing-console";
import { OwnerOfferConsole } from "@/features/billing/owner-offer-console";
import { OwnerComplimentaryTrialConsole } from "@/features/billing/owner-complimentary-trial-console";
import { OwnerMfaGate } from "@/features/billing/owner-mfa-gate";
import { OwnerAuditLog } from "@/features/billing/owner-audit-log";
import { OwnerPaymentIncidentConsole } from "@/features/billing/owner-payment-incident-console";

export const metadata: Metadata = { title: "Owner Console", robots: {index:false,follow:false} };
export const dynamic = "force-dynamic";

export default async function OwnerPage() {
  await requireOwnerUser();
  const verified = await hasOwnerStepUp(await createClient());
  return <main className="owner-console">
    <header className="owner-console-header">
      <div><p className="sites-eyebrow">PRIVATE MANAGEMENT</p><h1>Owner Console</h1><p>Manage commercial settings, customer access, refunds and platform audit history.</p></div>
      <Link className="sites-secondary-button" href="/dashboard">Back to workspace</Link>
    </header>
    {verified ? <>
      <section className="owner-console-section">
        <h2>Affiliate management</h2>
        <p>Review payout requests, check UPI details and record completed transfers.</p>
        <Link className="sites-primary-button" href="/dashboard/owner/affiliates" prefetch={false}>Review affiliate payouts →</Link>
      </section>
      <OwnerPricingConsole />
      <OwnerOfferConsole />
      <OwnerComplimentaryTrialConsole />
      <OwnerRefundConsole />
      <OwnerPaymentIncidentConsole />
      <OwnerAuditLog />
    </> : <OwnerMfaGate />}
  </main>;
}
