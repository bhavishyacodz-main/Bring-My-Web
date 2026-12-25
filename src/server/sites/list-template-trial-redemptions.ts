import "server-only";

import { createClient } from "@/lib/supabase/server";

export type TemplateTrialRedemption = {
  id: string;
  template_id: string;
  site_id: string;
  activated_at: string;
  expires_at: string;
};

export type TrialHistoryResult<T> = { available: true; records: T[] } | { available: false };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validTimestamp = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));

export async function listTemplateTrialRedemptions(userId: string): Promise<TrialHistoryResult<TemplateTrialRedemption>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_template_trial_redemptions")
    .select("id,template_id,site_id,activated_at,expires_at")
    .eq("owner_id", userId)
    .order("activated_at", { ascending: false });
  if (error || !Array.isArray(data)) { console.error("[template-trial-history] redemption query unavailable", { code: error?.code ?? "INVALID_RESULT" }); return { available: false }; }
  const valid = data.every((row) => row && typeof row === "object" && UUID.test(row.id) && UUID.test(row.site_id) && typeof row.template_id === "string" && /^[a-z][a-z0-9_-]{0,63}$/.test(row.template_id) && validTimestamp(row.activated_at) && validTimestamp(row.expires_at) && Date.parse(row.expires_at) === Date.parse(row.activated_at) + 24 * 60 * 60 * 1000);
  if (!valid) { console.error("[template-trial-history] redemption data failed validation"); return { available: false }; }
  return { available: true, records: data as TemplateTrialRedemption[] };
}

export type TemplateFirstPublication = {
  template_id: string;
  site_id: string;
  first_published_at: string;
  entitlement_source: string;
};

export async function listTemplateFirstPublications(userId: string): Promise<TrialHistoryResult<TemplateFirstPublication>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_template_first_publications")
    .select("template_id,site_id,first_published_at,entitlement_source")
    .eq("owner_id", userId)
    .order("first_published_at", { ascending: false });
  if (error || !Array.isArray(data)) { console.error("[template-trial-history] first-publication query unavailable", { code: error?.code ?? "INVALID_RESULT" }); return { available: false }; }
  const valid = data.every((row) => row && typeof row === "object" && UUID.test(row.site_id) && typeof row.template_id === "string" && /^[a-z][a-z0-9_-]{0,63}$/.test(row.template_id) && validTimestamp(row.first_published_at) && ["trial", "payment", "complimentary", "complimentary_override"].includes(row.entitlement_source));
  if (!valid) { console.error("[template-trial-history] first-publication data failed validation"); return { available: false }; }
  return { available: true, records: data as TemplateFirstPublication[] };
}
