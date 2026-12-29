import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import OwnerAccessPage from "@/app/dashboard/owner/access/page";
import { requireOwnerUser } from "@/server/auth/require-owner";

const mock = vi.hoisted(() => ({ user: vi.fn(), redirect: vi.fn((path: string): never => { throw new Error("REDIRECT:" + path); }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/require-user", () => ({ requireUser: mock.user }));
vi.mock("next/navigation", () => ({ redirect: mock.redirect }));
vi.mock("@/lib/supabase/env", () => ({ getSupabasePublicEnvironment: () => ({ url: "https://example.supabase.co", publishableKey: "not-rendered" }) }));
const owner = { id: "fb2b2cea-8306-4326-b8a4-0d1c6a71f71d" };
const customer = { id: "customer", email: "customer@example.test" };

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("owner access recovery", () => {
  it("preserves the requested owner destination on access denial", async () => {
    vi.stubEnv("BRINGMYWEB_OWNER_USER_IDS", "");
    mock.user.mockResolvedValue(customer);
    await expect(requireOwnerUser("/dashboard/owner/affiliates")).rejects.toThrow("REDIRECT:/dashboard/owner/access?next=%2Fdashboard%2Fowner%2Faffiliates");
  });

  it("allows the verified owner through the identity guard", async () => {
    mock.user.mockResolvedValue(owner);
    await expect(requireOwnerUser()).resolves.toEqual(owner);
  });

  it("shows a safe account-switch option with the active identity and project", async () => {
    vi.stubEnv("BRINGMYWEB_OWNER_USER_IDS", "");
    mock.user.mockResolvedValue(customer);
    const html = renderToStaticMarkup(await OwnerAccessPage({ searchParams: Promise.resolve({ next: "https://evil.example" }) }));
    expect(html).toContain("customer@example.test");
    expect(html).toContain("example.supabase.co");
    expect(html).toContain("next=%2Fdashboard%2Fowner");
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("not-rendered");
  });

  it("returns recognized owners to the MFA-gated destination", async () => {
    mock.user.mockResolvedValue(owner);
    await expect(OwnerAccessPage({ searchParams: Promise.resolve({ next: "/dashboard/owner/affiliates" }) })).rejects.toThrow("REDIRECT:/dashboard/owner/affiliates");
  });
});
