import "server-only";

import { createClient } from "@/lib/supabase/server";

export type TemplateTrialRedemption = {
  id: string;
  template_id: string;
  site_id: string;
  activated_at: string;
  expires_at: string;
};

export async function listTemplateTrialRedemptions(userId: string): Promise<TemplateTrialRedemption[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_template_trial_redemptions")
    .select("id,template_id,site_id,activated_at,expires_at")
    .eq("owner_id", userId)
    .order("activated_at", { ascending: false });
  if (error || !Array.isArray(data)) return null;
  return data as TemplateTrialRedemption[];
}
