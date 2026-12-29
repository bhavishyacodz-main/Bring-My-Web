import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/owner/operations/route";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  mfa: vi.fn(),
  rpc: vi.fn(),
  reconcile: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ rpc: mocks.rpc }),
}));
vi.mock("@/server/auth/require-owner", () => ({ isOwnerUserId: mocks.owner }));
vi.mock("@/server/auth/owner-step-up", () => ({ hasOwnerStepUp: mocks.mfa }));
vi.mock("@/server/billing/razorpay", () => ({ isRazorpayKeyId: () => true }));
vi.mock("@/server/billing/reconcile", () => ({
  reconcilePayments: mocks.reconcile,
}));

const overview = {
  action: "overview",
  search: " customer@example.test ",
  filter: "all",
  page: 0,
};
const reconcile = { action: "reconcile", confirm: "check-live-orders" };
function send(body: object, origin = "https://example.test") {
  return POST(
    new Request("https://example.test/api/owner/operations", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_URL", "https://example.test");
  vi.stubEnv("RAZORPAY_MODE", "live");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "fixture-secret");
  mocks.owner.mockReturnValue(true);
  mocks.mfa.mockResolvedValue(true);
  mocks.rpc.mockResolvedValue({ data: { rows: [] } });
});
afterEach(() => vi.unstubAllEnvs());

it("never reads customers or checks payments without same origin, owner and MFA", async () => {
  for (const input of [overview, reconcile]) {
    expect((await send(input, "https://other.test")).status).toBe(403);
    mocks.owner.mockReturnValueOnce(false);
    expect((await send(input)).status).toBe(403);
    mocks.mfa.mockResolvedValueOnce(false);
    expect((await send(input)).status).toBe(403);
  }
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.reconcile).not.toHaveBeenCalled();
});
it("limits queries, avoids caching and only reports key presence", async () => {
  expect((await send({ ...overview, page: -1 })).status).toBe(400);
  expect((await send({ ...overview, filter: "unknown" })).status).toBe(400);
  const r = await send(overview);
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("owner_operations", {
    p_search: "customer@example.test",
    p_filter: "all",
    p_page: 0,
  });
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(await r.text()).not.toContain("fixture-secret");
});
it("does not turn a failed RPC into an empty summary", async () => {
  mocks.rpc.mockResolvedValueOnce({ error: { message: "failure" } });
  expect((await send(overview)).status).toBe(503);
});
it("requires explicit Live reconciliation confirmation", async () => {
  expect((await send({ action: "reconcile" })).status).toBe(409);
  vi.stubEnv("RAZORPAY_MODE", "test");
  expect((await send(reconcile)).status).toBe(409);
  expect(mocks.reconcile).not.toHaveBeenCalled();
  vi.stubEnv("RAZORPAY_MODE", "live");
  mocks.reconcile.mockResolvedValueOnce(Response.json({ scanned: 0 }));
  expect((await send(reconcile)).status).toBe(200);
  expect(mocks.reconcile).toHaveBeenCalledTimes(1);
});
