import { describe, expect, it } from "vitest";
import { classifySupabaseAuthFailure } from "@/lib/supabase/auth-failure";

describe("classifySupabaseAuthFailure", () => {
  it("treats an absent user without an auth error as an expired session", () => {
    expect(classifySupabaseAuthFailure(null)).toMatchObject({
      status: 401,
      code: "SESSION_EXPIRED",
    });
  });

  it("recognizes invalid JWT and missing-session errors", () => {
    expect(classifySupabaseAuthFailure({ name: "AuthSessionMissingError", status: 400 })).toMatchObject({ status: 401, code: "SESSION_EXPIRED" });
    expect(classifySupabaseAuthFailure({ status: 401 })).toMatchObject({ status: 401 });
    expect(classifySupabaseAuthFailure({ code: "session_not_found" })).toMatchObject({ status: 401 });
  });

  it("does not misreport an authentication service outage as an expired session", () => {
    expect(classifySupabaseAuthFailure({ status: 503, code: "unexpected_failure" })).toMatchObject({
      status: 503,
      code: "AUTH_UNAVAILABLE",
    });
    expect(classifySupabaseAuthFailure(new Error("network unavailable"))).toMatchObject({ status: 503 });
  });
});
