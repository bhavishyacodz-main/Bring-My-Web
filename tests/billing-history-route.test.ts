import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn(), createServiceClientMock: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));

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
  const builder = {
    eq: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
    limit,
    in: vi.fn(),
  };
  builder.in.mockReturnValue(builder);
  builder.eq.mockReturnValue(builder);
  builder.or.mockReturnValue(builder);
  builder.order.mockReturnValue(builder);
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
    from: vi.fn((table: string) => ({
      select: vi.fn().mockReturnValue(table === "billing_orders" ? builder : {
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        in: vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
    })),
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  });
  return { limit, eq: builder.eq, or: builder.or, order: builder.order };
}
const request = (path = "/api/billing/history") => new Request("https://bringmyweb.test" + path);

beforeEach(() => {
  vi.clearAllMocks();
  createServiceClientMock.mockReturnValue({
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        in: vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
    }),
  });
});

describe("customer billing history API", () => {
  it("returns server-calculated refund eligibility for a recent paid order", async () => {
    const { eq } = configure([order()]);
    const response = await GET(request());
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(eq).toHaveBeenCalledWith("owner_id", userId);
    expect(result.orders[0].refund_window_eligible).toBe(true);
    expect(result.orders[0].refund_window_reason).toContain("within three days");
    expect(result.orders[0].refund_deadline_at).toEqual(expect.any(String));
    expect(result.orders[0].refund_status_available).toBe(true);
    expect(result.orders[0].payment_mode).toBe("unknown");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("marks an expired refund window as unavailable", async () => {
    configure([order({ paid_at: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString() })]);
    const response = await GET(request());
    const result = await response.json();
    expect(result.orders[0].refund_window_eligible).toBe(false);
    expect(result.orders[0].refund_window_reason).toContain("expired");
  });

  it("does not offer refunds for unpaid orders or missing payment dates", async () => {
    configure([
      order({ status: "pending" }),
      order({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", paid_at: null }),
    ]);
    const response = await GET(request());
    const result = await response.json();
    expect(result.orders.map((item: { refund_window_eligible: boolean }) => item.refund_window_eligible)).toEqual([false, false]);
  });

  it("returns an error when the authenticated payment history cannot be loaded", async () => {
    configure([], { message: "database unavailable" });
    const response = await GET(request());
    expect(response.status).toBe(503);
  });

  it("returns a bounded first page and a stable cursor when older orders remain", async () => {
    const rows = [
      order({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", created_at: "2026-12-23T12:00:00.000Z" }),
      order({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", created_at: "2026-12-22T12:00:00.000Z" }),
    ];
    configure(rows);
    const response = await GET(request("/api/billing/history?limit=1"));
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result.orders).toHaveLength(1);
    expect(result.nextCursor).toEqual(expect.any(String));
  });

  it("applies the cursor filter for the next page", async () => {
    const { or } = configure([]);
    const cursor = Buffer.from(JSON.stringify({
      createdAt: "2026-12-22T12:00:00.000Z",
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    })).toString("base64url");
    const response = await GET(request("/api/billing/history?cursor=" + encodeURIComponent(cursor)));
    expect(response.status).toBe(200);
    expect(or).toHaveBeenCalledWith(expect.stringContaining("created_at.lt.2026-12-22T12:00:00.000Z"));
  });

  it("rejects malformed cursors and page sizes", async () => {
    configure([]);
    expect((await GET(request("/api/billing/history?cursor=not-a-cursor"))).status).toBe(400);
    expect((await GET(request("/api/billing/history?limit=101"))).status).toBe(400);
  });

  it("does not query trial history while paging payment transactions", async () => {
    configure([order()]);
    const response = await GET(request());
    expect(response.status).toBe(200);
    const client = await createClientMock.mock.results[0].value;
    expect(client.from).toHaveBeenCalledWith("billing_orders");
    expect(client.from).toHaveBeenCalledWith("billing_refund_requests");
    expect(client.from).not.toHaveBeenCalledWith("site_template_trial_redemptions");
  });

  it("requires an authenticated customer", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    const response = await GET(request());
    expect(response.status).toBe(401);
  });
});
