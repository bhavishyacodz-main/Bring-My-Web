import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { createServerClientMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({ createServerClient: createServerClientMock }));
vi.mock("@/lib/supabase/env", () => ({
  getSupabasePublicEnvironment: () => ({
    url: "http://127.0.0.1:54321",
    publishableKey: "sb_publishable_test",
  }),
}));

import { updateSession } from "@/lib/supabase/proxy";

describe("Supabase session proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createServerClientMock.mockImplementation((_url, _key, options) => ({
      auth: {
        getClaims: async () => {
          options.cookies.setAll(
            [{
              name: "sb-project-auth-token",
              value: "rotated-session",
              options: { httpOnly: true, path: "/", sameSite: "lax" },
            }],
            {
              "Cache-Control": "private, no-store",
              Vary: "Cookie",
            },
          );
          return { data: { claims: {} }, error: null };
        },
      },
    }));
  });

  it("propagates refreshed cookies and Supabase cache headers", async () => {
    const request = new NextRequest("http://localhost:3000/dashboard");
    const response = await updateSession(request);

    expect(request.cookies.get("sb-project-auth-token")?.value).toBe("rotated-session");
    expect(response.cookies.get("sb-project-auth-token")?.value).toBe("rotated-session");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie");
  });
});
