import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));

import { GET } from "@/app/api/billing/history/route";

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const order = (overrides: Record<string, unknown> = {}) => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  site_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  template_id: "tpl_biostudio_v1",
  duration_days: 30,
  base_price_inr: 199,
  discount_percent: 0,
  amount_due_inr: 199,
  currency: "INR",
  status: "paid",
  razorpay_payment_id: "pay_12345678",
  created_at: new Date().toISOString(),
  paid_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  failure_code: null,
  ...overrides,
});

function configure(rows: unknown[], error: unknown = null) {
  const limit = vi.fn().mockResolvedValue({ data: rows, error });
  const orderBy = vi.fn().mockReturnValue({ limit });
  const eq = vi.fn().mockReturnValue({ order: orderBy });
  const select = vi.fn().mockReturnValue({ eq });
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
    from: vi.fn().mockReturnValue({ select }),
  });
  return { limit, eq };
}

beforeEach(() => vi.clearAllMocks());

describe("customer billing history API", () => {
  it("returns server-calculated refund eligibility for a recent paid order", async () => {
    const { eq } = configure([order()]);
    const response = await GET();
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(eq).toHaveBeenCalledWith("owner_id", userId);
    expect(result.orders[0].refund_window_eligible).toBe(true);
    expect(result.orders[0].refund_window_reason).toContain("within three days");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("marks an expired refund window as unavailable", async () => {
    configure([order({ paid_at: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString() })]);
    const response = await GET();
    const result = await response.json();
    expect(result.orders[0].refund_window_eligible).toBe(false);
    expect(result.orders[0].refund_window_reason).toContain("expired");
  });

  it("does not offer refunds for unpaid orders or missing payment dates", async () => {
    configure([
      order({ status: "pending" }),
      order({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", paid_at: null }),
    ]);
    const response = await GET();
    const result = await response.json();
    expect(result.orders.map((item: { refund_window_eligible: boolean }) => item.refund_window_eligible)).toEqual([false, false]);
  });

  it("returns an error when the authenticated payment history cannot be loaded", async () => {
    configure([], { message: "database unavailable" });
    const response = await GET();
    expect(response.status).toBe(503);
  });

  it("requires an authenticated customer", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    const response = await GET();
    expect(response.status).toBe(401);
  });
});
