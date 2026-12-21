import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, sameOriginMock, createRazorpayOrderMock, fetchOrderMock, fetchPaymentsMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  createRazorpayOrderMock: vi.fn(),
  fetchOrderMock: vi.fn(),
  fetchPaymentsMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/billing/razorpay", () => ({
  createRazorpayOrder: createRazorpayOrderMock,
  fetchRazorpayOrder: fetchOrderMock,
  fetchRazorpayOrderPayments: fetchPaymentsMock,
  isRazorpayKeyId: (value: string | undefined, mode: "test" | "live") => typeof value === "string" && new RegExp("^rzp_" + mode + "_[A-Za-z0-9]+$").test(value),
}));

import { POST } from "@/app/api/billing/orders/route";

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const siteId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const requestKey = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const orderId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

function request(body: unknown, contentType = "application/json") {
  return new Request("https://example.test/api/billing/orders", {
    method: "POST",
    headers: { "content-type": contentType },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_example123");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  sameOriginMock.mockReturnValue(true);
  const rpc = vi.fn().mockResolvedValue({
    data: [{
      order_id: orderId,
      site_id: siteId,
      amount_due_inr: 199,
      status: "pending",
      razorpay_order_id: null,
      discount_percent: 0,
      expires_at: "2099-12-21T12:20:00.000Z",
    }],
    error: null,
  });
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
    rpc,
  });
  createRazorpayOrderMock.mockResolvedValue({ id: "order_1234567890abcdef" });
  fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "expired" });
  fetchPaymentsMock.mockResolvedValue([]);
  createServiceClientMock.mockReturnValue({
    rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("customer billing order API", () => {
  it("rejects cross-origin requests before creating a billing order", async () => {
    sameOriginMock.mockReturnValue(false);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("requires an authenticated customer", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(401);
  });

  it("requires JSON and validates the site, duration and request key", async () => {
    const contentTypeResponse = await POST(request({ siteId, durationDays: 30, requestKey }, "text/plain"));
    expect(contentTypeResponse.status).toBe(415);
    const invalidResponse = await POST(request({ siteId, durationDays: 14, requestKey }));
    expect(invalidResponse.status).toBe(400);
  });

  it("does not create a provider order when Test Mode credentials are missing", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_not-allowed");
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("serializes provider-order creation with a database checkout lease", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({ data: false, error: null });
    createServiceClientMock.mockReturnValue({ rpc: serviceRpc });
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(409);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    expect(serviceRpc).toHaveBeenCalledWith("claim_billing_order_checkout", { p_order_id: orderId });
  });

  it("creates a provider order from the server-priced local billing order", async () => {
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(201);
    expect(createRazorpayOrderMock).toHaveBeenCalledWith(expect.objectContaining({
      amountInr: 199,
      receipt: orderId,
      billingOrderId: orderId,
      siteId,
      credentials: { keyId: "rzp_test_example123", keySecret: "test-secret", mode: "test" },
    }));
    await expect(response.json()).resolves.toMatchObject({
      orderId,
      razorpayOrderId: "order_1234567890abcdef",
      amount: 19900,
      currency: "INR",
    });
  });

  it("reconciles an expired provider order with no captured payment before allowing retry", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    const serviceRpc = vi.fn().mockResolvedValue({ data: true, error: null });
    createServiceClientMock.mockReturnValue({ rpc: serviceRpc });
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "expired" });
    fetchPaymentsMock.mockResolvedValue([]);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(409);
    expect(serviceRpc).toHaveBeenCalledWith("expire_unpaid_billing_order", {
      p_order_id: orderId, p_provider_order_status: "expired", p_no_captured_payment: true,
    });
  });

  it("fulfils a provider-confirmed captured payment after local checkout expiry", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "paid" });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_1234567890abcdef", order_id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "captured" }]);
    const serviceRpc = vi.fn().mockResolvedValue({ data: [{ order_id: orderId }], error: null });
    createServiceClientMock.mockReturnValue({ rpc: serviceRpc });
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(409);
    expect(serviceRpc).toHaveBeenCalledWith("complete_billing_order", {
      p_razorpay_order_id: "order_1234567890abcdef",
      p_razorpay_payment_id: "pay_1234567890abcdef",
      p_amount_paise: 19900,
      p_currency: "INR",
    });
  });

  it("rejects a streamed oversized body before the billing RPC", async () => {
    const response = await POST(request({ siteId, durationDays: 30, requestKey, extra: "x".repeat(5000) }));
    expect(response.status).toBe(413);
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
  });
});
