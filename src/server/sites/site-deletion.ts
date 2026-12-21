import "server-only";

import { createClient } from "@/lib/supabase/server";

export type SiteDeletionRequest = { requestedAt: string; graceUntil: string };

export async function getSiteDeletionRequestForUser(userId: string, siteId: string): Promise<SiteDeletionRequest | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("site_deletion_requests")
    .select("requested_at, grace_until")
    .eq("site_id", siteId).eq("owner_id", userId).eq("status", "pending").maybeSingle();
  if (error) throw new Error("This website's deletion status could not be loaded. Please try again.");
  if (!data || typeof data.requested_at !== "string" || typeof data.grace_until !== "string") return null;
  return { requestedAt: data.requested_at, graceUntil: data.grace_until };
}
