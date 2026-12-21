import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { listSitesForUser } from "@/server/sites/list-sites";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { BillingWorkspace } from "@/features/billing/billing-workspace";

export const metadata: Metadata = { title: "Billing & Plans" };
export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ site?: string | string[] }> }) {
  const user = await requireUser("/dashboard/billing");
  const [sites, plansResult] = await Promise.all([
    listSitesForUser(user.id),
    listPublicCommercialPlans().then((plans) => ({ plans, error: "" })).catch(() => ({
      plans: [],
      error: "Publishing plans could not be loaded. Check your connection and retry.",
    })),
  ]);
  const { site } = await searchParams;
  const requestedSiteId = typeof site === "string" ? site : "";
  const validSite = sites.find((item) => item.id === requestedSiteId);
  return <BillingWorkspace
    sites={sites}
    plans={plansResult.plans}
    plansError={plansResult.error}
    initialSiteId={validSite?.id ?? sites[0]?.id}
    siteSelectionNotice={requestedSiteId && !validSite ? "The requested website is unavailable in this workspace. Select one of your websites below." : ""}
  />;
}
