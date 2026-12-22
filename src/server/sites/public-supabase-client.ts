import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicEnvironment } from "@/lib/supabase/env";

export function createPublicSupabaseClient() {
  const { url, publishableKey } = getSupabasePublicEnvironment();
  return createSupabaseClient(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
