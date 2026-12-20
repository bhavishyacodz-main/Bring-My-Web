import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicEnvironment } from "./env";

function isServerSecretKey(value: string) {
  if (value.startsWith("sb_secret_")) return true;
  const parts = value.split(".");
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { role?: unknown };
    return payload.role === "service_role";
  } catch {
    return false;
  }
}

export function createStorageAdminClient() {
  const { url } = getSupabasePublicEnvironment();
  // Prefer the modern secret key. The local-only legacy variable remains
  // supported for Supabase CLI stacks that still print a service_role JWT.
  const secretKey = process.env.SUPABASE_SECRET_KEY ?? process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;
  if (!secretKey || !isServerSecretKey(secretKey)) {
    throw new Error("A Supabase secret key or local service_role key must be configured for trusted Storage deletion.");
  }

  return createSupabaseClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
