import type { Metadata } from "next";
import { requireUser } from "@/server/auth/require-user";
import { listSitesForUser } from "@/server/sites/list-sites";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { BillingWorkspace } from "@/features/billing/billing-workspace";

export const metadata: Metadata = { title: "Billing & Plans" };
export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ site?: string | string[]; duration?: string | string[]; returnTo?: string | string[] }> }) {
  const { site, duration, returnTo } = await searchParams;
  const requestedSiteId = typeof site === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(site) ? site : "";
  const requestedDuration = typeof duration === "string" ? Number(duration) : 30;
  const safeDuration = [7, 30, 90, 180, 365].includes(requestedDuration) ? requestedDuration : 30;
  const requestedReturnTo = typeof returnTo === "string" ? returnTo : "";
  const safeReturnTo = requestedSiteId && (
    requestedReturnTo === "/dashboard/sites/" + requestedSiteId + "/edit" ||
    requestedReturnTo === "/dashboard/sites/" + requestedSiteId + "/gym"
  ) ? requestedReturnTo : "";
  const returnQuery = new URLSearchParams();
  if (requestedSiteId) returnQuery.set("site", requestedSiteId);
  returnQuery.set("duration", String(safeDuration));
  if (safeReturnTo) returnQuery.set("returnTo", safeReturnTo);
  const user = await requireUser("/dashboard/billing?" + returnQuery.toString());
  const [sites, plansResult] = await Promise.all([
    listSitesForUser(user.id),
    listPublicCommercialPlans().then((plans) => ({ plans, error: "" })).catch(() => ({
      plans: [],
      error: "Publishing plans could not be loaded. Check your connection and retry.",
    })),
  ]);
  const initialDurationDays = safeDuration;
  const validSite = sites.find((item) => item.id === requestedSiteId);
  const entitlementSite = validSite ?? (!requestedSiteId ? sites[0] : undefined);
  const complimentaryPublishing = entitlementSite?.templateId !== "tpl_gym_membership_manager_v1" &&
    entitlementSite?.accountComplimentaryPermanent === true;
  return <BillingWorkspace
    sites={sites}
    complimentaryPublishing={complimentaryPublishing}
    plans={plansResult.plans}
    plansError={plansResult.error}
    initialSiteId={requestedSiteId ? validSite?.id ?? "" : sites[0]?.id}
    returnTo={safeReturnTo}
    accountLabel={user.email ? user.email.split("@")[0] : "Your account"}
    initialDurationDays={initialDurationDays}
    siteSelectionNotice={requestedSiteId && !validSite ? "The requested website is unavailable in this workspace. Select one of your websites below." : ""}
  />;
}
