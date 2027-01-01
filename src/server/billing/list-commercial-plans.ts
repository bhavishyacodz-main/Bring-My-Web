import "server-only";
import {effectiveListingPlans} from "@/features/designs/listing-prices";

import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export type PublicCommercialPlan = {
  templateId: string;
  durationDays: number;
  priceInr: number;
  limits: {
    storageMb: number;
    trafficGbPer30Days: number;
    productsOrServices: number | null;
    courses: number | null;
    faculty: number | null;
    vehicles: number | null;
    drivers: number | null;
    enquiriesPer30Days: number | null;
    enquiriesMode: "limited" | "whatsapp-based" | "in-app";
    bookingRequestsPer30Days: number | null;
  };
  support: "standard" | "priority";
};

type CommercialPlanRow = {
  template_id: string;
  duration_days: number;
  price_inr: number;
  storage_mb: number;
  traffic_gb_per_30_days: number;
  products_or_services_limit: number | null;
  courses_limit: number | null;
  faculty_limit: number | null;
  vehicles_limit: number | null;
  drivers_limit: number | null;
  enquiries_per_30_days: number | null;
  enquiries_mode: "limited" | "whatsapp-based" | "in-app";
  booking_requests_per_30_days: number | null;
  support_tier: "standard" | "priority";
};

async function readPublicCommercialPlans(useServiceRole: boolean): Promise<PublicCommercialPlan[]> {
  const supabase = useServiceRole ? createServiceClient() : await createClient();
  const { data, error } = await supabase
    .from("commercial_plan_catalog")
    .select("template_id,duration_days,price_inr,storage_mb,traffic_gb_per_30_days,products_or_services_limit,courses_limit,faculty_limit,vehicles_limit,drivers_limit,enquiries_per_30_days,enquiries_mode,booking_requests_per_30_days,support_tier")
    .eq("is_active", true)
    .order("template_id", { ascending: true })
    .order("duration_days", { ascending: true });

  if (error || !Array.isArray(data)) {
    throw new Error("The current publishing plans could not be loaded.");
  }

  const rows = data as unknown as CommercialPlanRow[];
  return rows.map((row) => ({
    templateId: row.template_id,
    durationDays: row.duration_days,
    priceInr: row.price_inr,
    limits: {
      storageMb: row.storage_mb,
      trafficGbPer30Days: row.traffic_gb_per_30_days,
      productsOrServices: row.products_or_services_limit,
      courses: row.courses_limit,
      faculty: row.faculty_limit,
      vehicles: row.vehicles_limit,
      drivers: row.drivers_limit,
      enquiriesPer30Days: row.enquiries_per_30_days,
      enquiriesMode: row.enquiries_mode,
      bookingRequestsPer30Days: row.booking_requests_per_30_days,
    },
    support: row.support_tier,
  }));
}


const readCachedPublicCommercialPlans = unstable_cache(
  () => readPublicCommercialPlans(true),
  ["public-commercial-plan-catalog-v1"],
  { revalidate: 60, tags: ["commercial-plan-catalog"] },
);

export async function listPublicCommercialPlans(): Promise<PublicCommercialPlan[]> {
  // Public catalogue data is safe to cache; local development without a service
  // key keeps the existing authenticated/anonymous client fallback.
  return process.env.SUPABASE_SERVICE_ROLE_KEY
    ? readCachedPublicCommercialPlans()
    : readPublicCommercialPlans(false);
}

// Site-specific rows are fetched under the authenticated caller's identity.
// Hidden listings remain renewable; no private listing metadata is returned.
export async function listCommercialPlansForSites(
  sites: {id:string;templateId:string}[],
  plans: PublicCommercialPlan[],
): Promise<(PublicCommercialPlan & {siteId?:string})[]> {
  if(!sites.length) return plans;
  const client=await createClient();
  const {data,error}=await client.rpc("get_my_studio_site_prices");
  if(error||!Array.isArray(data))throw Error("Website prices are temporarily unavailable.");
  const rows=data.flatMap(row=>{
    const site=sites.find(s=>s.id===row.site_id);
    if(!site)return [];
    return effectiveListingPlans(plans.filter(plan=>plan.templateId===site.templateId),row.price_overrides,row.price_overrides?._custom===true).map(plan=>({...plan,siteId:site.id}));
  });
  return [...plans,...rows];
}
