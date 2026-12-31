import { Operations } from "@/features/owner/operations";
import "@/features/billing/commerce.css";
import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { requireOwnerUser } from "@/server/auth/require-owner";
import { OwnerMfaGate } from "@/features/billing/owner-mfa-gate";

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
    {verified ? <><Link className="sites-secondary-button" href="/dashboard/owner/templates">Manage templates →</Link><Operations/></> : <OwnerMfaGate />}
  </main>;
}
