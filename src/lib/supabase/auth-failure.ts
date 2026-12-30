export type SupabaseAuthFailure = {
  status: 401 | 503;
  code: "SESSION_EXPIRED" | "AUTH_UNAVAILABLE";
  message: string;
};

const SESSION_ERROR_CODES = new Set([
  "bad_jwt",
  "invalid_token",
  "session_not_found",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_not_found",
]);

export function classifySupabaseAuthFailure(error: unknown): SupabaseAuthFailure {
  if (error === null || error === undefined) {
    return {
      status: 401,
      code: "SESSION_EXPIRED",
      message: "Your session has expired. Sign in again to continue.",
    };
  }

  const value = error && typeof error === "object"
    ? error as { status?: unknown; code?: unknown; name?: unknown }
    : null;
  const code = typeof value?.code === "string" ? value.code.toLowerCase() : "";
  if (value?.name === "AuthSessionMissingError" || value?.status === 401 || SESSION_ERROR_CODES.has(code)) {
    return {
      status: 401,
      code: "SESSION_EXPIRED",
      message: "Your session has expired. Sign in again to continue.",
    };
  }

  return {
    status: 503,
    code: "AUTH_UNAVAILABLE",
    message: "Authentication is temporarily unavailable. Please try again shortly.",
  };
}
