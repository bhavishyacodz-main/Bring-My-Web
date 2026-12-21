import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { listSitesForUser } from "@/server/sites/list-sites";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { BillingWorkspace } from "@/features/billing/billing-workspace";

export const metadata: Metadata = { title: "Billing & Plans" };
export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ site?: string | string[]; duration?: string | string[] }> }) {
  const { site, duration } = await searchParams;
  const requestedSiteId = typeof site === "string" ? site : "";
  const requestedDuration = typeof duration === "string" ? Number(duration) : 30;
  const safeDuration = [7, 30, 90, 180, 365].includes(requestedDuration) ? requestedDuration : 30;
  const returnQuery = new URLSearchParams();
  if (requestedSiteId) returnQuery.set("site", requestedSiteId);
  returnQuery.set("duration", String(safeDuration));
  const user = await requireUser("/dashboard/billing?" + returnQuery.toString());
  const [sites, plansResult] = await Promise.all([
    listSitesForUser(user.id),
    listPublicCommercialPlans().then((plans) => ({ plans, error: "" })).catch(() => ({
      plans: [],
      error: "Publishing plans could not be loaded. Check your connection and retry.",
    })),
  ]);
  const initialDurationDays = [7, 30, 90, 180, 365].includes(requestedDuration) ? requestedDuration : 30;
  const validSite = sites.find((item) => item.id === requestedSiteId);
  return <BillingWorkspace
    sites={sites}
    plans={plansResult.plans}
    plansError={plansResult.error}
    initialSiteId={validSite?.id ?? sites[0]?.id}
    initialDurationDays={initialDurationDays}
    siteSelectionNotice={requestedSiteId && !validSite ? "The requested website is unavailable in this workspace. Select one of your websites below." : ""}
  />;
}
