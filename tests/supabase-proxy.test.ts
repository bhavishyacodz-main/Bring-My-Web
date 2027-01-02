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
import { config, proxy, shouldUseSessionProxy } from "@/proxy";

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

  it("skips session refresh for public published websites and public APIs", async () => {
    const publicPaths = [
      "/",
      "/api/auth/signout",
      "/api/billing/razorpay/webhook",
      "/api/internal/billing/reconcile",
      "/s/example-gym",
      "/s",
      "/api/public/sites/example/assets/image",
      "/api/public/sites/example/enquiries",
      "/api/public",
    ];

    for (const pathname of publicPaths) {
      expect(shouldUseSessionProxy(pathname)).toBe(false);
      const response = await proxy(new NextRequest("http://localhost:3000" + pathname));
      expect(response.headers.get("x-middleware-next")).toBe("1");
    }

    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("continues refreshing sessions for private application routes", () => {
    for (const pathname of ["/dashboard", "/templates", "/login", "/api/sites", "/api/sites/example/draft"]) {
      expect(shouldUseSessionProxy(pathname)).toBe(true);
    }
  });

  it("excludes public website and public API paths in the Next matcher", () => {
    expect(config.matcher).toHaveLength(1);
    expect(config.matcher[0]).toContain("s(?:/|$)");
    expect(config.matcher[0]).toContain("api/public(?:/|$)");
  });
});
