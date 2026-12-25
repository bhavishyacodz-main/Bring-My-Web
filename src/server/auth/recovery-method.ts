export type AccountRecoveryMethod = "google" | "password" | "unsupported";

type RecoveryUser = {
  app_metadata?: Record<string, unknown> | null;
  identities?: Array<{ provider?: unknown } | null> | null;
} | null;

export function getAccountRecoveryMethod(user: RecoveryUser): AccountRecoveryMethod {
  if (!user) return "unsupported";
  const primary = typeof user.app_metadata?.provider === "string" ? user.app_metadata.provider : "";
  const providers = (user.identities ?? []).map(identity =>
    identity && typeof identity.provider === "string" ? identity.provider : ""
  );
  if (primary === "google" || providers.includes("google")) return "google";
  if (primary === "email" || providers.includes("email")) return "password";
  return "unsupported";
}
