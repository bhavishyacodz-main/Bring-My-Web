import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, sameOriginMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));

import { GET, POST } from "@/app/api/billing/refunds/route";

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const orderId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function request(body?: unknown) {
  return new Request("https://example.test/api/billing/refunds", {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: [], error: null }),
    }),
    rpc: vi.fn().mockResolvedValue({
      data: [{ refund_request_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", status: "pending", amount_inr: 199 }],
      error: null,
    }),
  });
});

describe("customer refund API", () => {
  it("requires authentication for refund history", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    const response = await GET(new Request("https://example.test/api/billing/refunds"));
    expect(response.status).toBe(401);
  });

  it("returns only the authenticated customer's refund history", async () => {
    const response = await GET(new Request("https://example.test/api/billing/refunds"));
    const client = await createClientMock.mock.results[0].value;
    expect(response.status).toBe(200);
    expect(client.from).toHaveBeenCalledWith("billing_refund_requests");
    expect(client.from().eq).toHaveBeenCalledWith("owner_id", userId);
    expect(client.from().range).toHaveBeenCalledWith(0, 25);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("rejects cross-origin refund requests before accessing the customer session", async () => {
    sameOriginMock.mockReturnValue(false);
    const response = await POST(request({ orderId, reason: "The service did not meet requirements." }));
    expect(response.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rejects JSONP media types before creating a refund request", async () => {
    const response = await POST(new Request("https://example.test/api/billing/refunds", {
      method: "POST",
      headers: { "content-type": "application/jsonp" },
      body: JSON.stringify({ orderId, reason: "A sufficiently detailed refund reason.", mobileNumber: "+919876543210" }),
    }));
    expect(response.status).toBe(415);
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("validates order ID, reason and unknown fields", async () => {
    const invalid = await POST(request({ orderId, reason: "short" }));
    expect(invalid.status).toBe(400);
    const extra = await POST(request({ orderId, reason: "A sufficiently detailed reason.", unexpected: true }));
    expect(extra.status).toBe(400);
  });

  it("creates a refund request through the authenticated database RPC", async () => {
    const response = await POST(request({ orderId, reason: "The service did not meet the agreed requirements.", mobileNumber: "+919876543210" }));
    const client = await createClientMock.mock.results[0].value;
    expect(response.status).toBe(201);
    expect(client.rpc).toHaveBeenCalledWith("request_billing_refund", {
      p_billing_order_id: orderId,
      p_reason: "The service did not meet the agreed requirements.",
      p_mobile_number: "+919876543210",
    });
    await expect(response.json()).resolves.toMatchObject({ refund: { status: "pending" } });
  });

  it("does not confirm a malformed refund RPC response", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({
        data: [{ refund_request_id: "not-a-uuid", status: "pending", amount_inr: 199 }],
        error: null,
      }),
    });
    const response = await POST(request({ orderId, reason: "The service did not meet the agreed requirements.", mobileNumber: "+919876543210" }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: expect.any(String) });
  });

  it("rejects a streamed oversized refund request", async () => {
    const response = await POST(request({ orderId, reason: "A sufficiently detailed reason.", extra: "x".repeat(5000) }));
    expect(response.status).toBe(413);
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
  });
});
