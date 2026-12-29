import "@/features/billing/commerce.css";
import type { Metadata } from "next";
import Link from "next/link";
import { requireOwnerUser } from "@/server/auth/require-owner";
import { OwnerRefundConsole } from "@/features/billing/owner-refund-console";
import { OwnerPricingConsole } from "@/features/billing/owner-pricing-console";
import { OwnerOfferConsole } from "@/features/billing/owner-offer-console";
import { OwnerComplimentaryTrialConsole } from "@/features/billing/owner-complimentary-trial-console";
import { OwnerMfaGate } from "@/features/billing/owner-mfa-gate";
import { OwnerAuditLog } from "@/features/billing/owner-audit-log";
import { OwnerPaymentIncidentConsole } from "@/features/billing/owner-payment-incident-console";

export const metadata: Metadata = { title: "Owner Console" };
export const dynamic = "force-dynamic";

export default async function OwnerPage() {
  await requireOwnerUser();
  return <main className="owner-console">
    <header className="owner-console-header">
      <div><p className="sites-eyebrow">PRIVATE MANAGEMENT</p><h1>Owner Console</h1><p>Manage commercial settings, customer access, refunds and platform audit history.</p></div>
      <Link className="sites-secondary-button" href="/dashboard">Back to workspace</Link>
    </header>
    <OwnerMfaGate>
      <Link className="sites-secondary-button" href="/dashboard/owner/affiliates">Affiliate management · Review payouts</Link>
      <OwnerPricingConsole />
      <OwnerOfferConsole />
      <OwnerComplimentaryTrialConsole />
      <OwnerRefundConsole />
      <OwnerPaymentIncidentConsole />
      <OwnerAuditLog />
    </OwnerMfaGate>
  </main>;
}
