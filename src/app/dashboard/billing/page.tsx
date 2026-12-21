import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { listSitesForUser } from "@/server/sites/list-sites";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { BillingWorkspace } from "@/features/billing/billing-workspace";

export const metadata: Metadata = { title: "Billing & Plans" };
export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const user = await requireUser("/dashboard/billing");
  const [sites, plans] = await Promise.all([
    listSitesForUser(user.id),
    listPublicCommercialPlans().catch(() => []),
  ]);
  return <BillingWorkspace sites={sites} plans={plans} />;
}
