import "server-only";

import type { createClient } from "@/lib/supabase/server";

type AuthClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Financial owner actions require an authenticated MFA session (AAL2).
 * Fail closed when MFA assurance cannot be read.
 */
export async function hasOwnerStepUp(client: AuthClient): Promise<boolean> {
  try {
    // Verify on this client before the MFA helper reads the cookie-backed session.
    const verified = await client.auth.getUser();
    if (verified.error || !verified.data.user) return false;
    const { data, error } =
      await client.auth.mfa.getAuthenticatorAssuranceLevel();
    return !error && data.currentLevel === "aal2";
  } catch {
    return false;
  }
}
