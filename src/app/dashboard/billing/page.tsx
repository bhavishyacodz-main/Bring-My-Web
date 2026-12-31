import "@/features/billing/commerce.css";
import type { Metadata } from "next";
import { getAppOrigin } from "@/server/auth/app-url";
import { requireUser } from "@/server/auth/require-user";
import { listSitesForUser } from "@/server/sites/list-sites";
import { plansForSite } from "@/features/designs/listing-prices";
import { listPublicCommercialPlans, listCommercialPlansForSites } from "@/server/billing/list-commercial-plans";
import { BillingWorkspace } from "@/features/billing/billing-workspace";

export const metadata: Metadata = { title: "Billing & Plans" };
export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ site?: string | string[]; duration?: string | string[]; returnTo?: string | string[]; order?: string | string[] }> }) {
  const { site, duration, returnTo, order } = await searchParams;
  const requestedSiteId = typeof site === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(site) ? site : "";
  const requestedDuration = typeof duration === "string" ? Number(duration) : 30;
  const safeRequestedDuration = Number.isSafeInteger(requestedDuration) && requestedDuration > 0 && requestedDuration <= 3650 ? requestedDuration : 30;
  const requestedReturnTo = typeof returnTo === "string" ? returnTo : "";
  const requestedOrderId = typeof order === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order) ? order : "";
  const safeReturnTo = requestedReturnTo === "/dashboard" ? "/dashboard" : requestedSiteId && (
    requestedReturnTo === "/dashboard/sites/" + requestedSiteId + "/edit" ||
    requestedReturnTo === "/dashboard/sites/" + requestedSiteId + "/gym"
  ) ? requestedReturnTo : "";
  const returnQuery = new URLSearchParams();
  if (requestedSiteId) returnQuery.set("site", requestedSiteId);
  returnQuery.set("duration", String(safeRequestedDuration));
  if (safeReturnTo) returnQuery.set("returnTo", safeReturnTo);
  if (requestedOrderId) returnQuery.set("order", requestedOrderId);
  const user = await requireUser("/dashboard/billing?" + returnQuery.toString());
  // Reuse the accountComplimentaryPermanent flags from the My Sites overview instead of a second entitlement RPC.
  const sites=await listSitesForUser(user.id);
  const plansResult=await listPublicCommercialPlans().then(plans=>listCommercialPlansForSites(sites,plans)).then((plans) => ({ plans, error: "" })).catch(() => ({
      plans: [],
      error: "Publishing plans could not be loaded. Check your connection and retry.",
    }));
  const validSite = sites.find((item) => item.id === requestedSiteId);
  const selectedSite = validSite ?? (!requestedSiteId ? sites[0] : undefined);
  const supportedDurations = plansForSite(plansResult.plans,selectedSite)
    .map((plan) => plan.durationDays)
    .filter((days) => Number.isSafeInteger(days) && days > 0);
  const initialDurationDays = supportedDurations.includes(safeRequestedDuration)
    ? safeRequestedDuration
    : supportedDurations.includes(30) ? 30 : supportedDurations[0] ?? 30;
  return <BillingWorkspace
    sites={sites}
    publicOrigin={getAppOrigin()}
    plans={plansResult.plans}
    plansError={plansResult.error}
    initialSiteId={requestedSiteId ? validSite?.id ?? "" : sites.length === 1 ? sites[0]?.id : ""}
    initialOrderId={requestedOrderId}
    returnTo={safeReturnTo}
    accountLabel="Your account"
    initialDurationDays={initialDurationDays}
    siteSelectionNotice={requestedSiteId && !validSite ? "The requested website is unavailable in this workspace. It may have been deleted or transferred. Select another website below or contact support if this looks incorrect." : ""}
  />;
}
