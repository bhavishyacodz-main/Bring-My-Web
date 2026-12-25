import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createServiceClientMock, fetchRazorpayOrderMock, fetchRazorpayOrderPaymentsMock, isRazorpayKeyIdMock, serviceRpcMock, orderMock } = vi.hoisted(() => ({
  createServiceClientMock: vi.fn(),
  fetchRazorpayOrderMock: vi.fn(),
  fetchRazorpayOrderPaymentsMock: vi.fn(),
  isRazorpayKeyIdMock: vi.fn(),
  serviceRpcMock: vi.fn(),
  orderMock: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/server/billing/razorpay", () => ({
  fetchRazorpayOrder: fetchRazorpayOrderMock,
  fetchRazorpayOrderPayments: fetchRazorpayOrderPaymentsMock,
  isRazorpayKeyId: isRazorpayKeyIdMock,
}));

import { GET } from "@/app/api/internal/billing/reconcile/route";

const attempt = {
  id: "attempt-id",
  billing_order_id: "billing-order-id",
  razorpay_order_id: "order_1234567890abcdef",
  amount_inr: 199,
  currency: "INR",
  provider_status: "created",
  provider_mode: "test",
};

function request(secret = "cron-secret-that-is-long-enough-for-tests") {
  return new Request("https://example.test/api/internal/billing/reconcile", {
    headers: { authorization: `Bearer ${secret}` },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "cron-secret-that-is-long-enough-for-tests");
  vi.stubEnv("RAZORPAY_MODE", "test");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_example123");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  isRazorpayKeyIdMock.mockReturnValue(true);
  fetchRazorpayOrderMock.mockResolvedValue({ id: attempt.razorpay_order_id, amount: 19900, currency: "INR", status: "paid", attempts: 1 });
  fetchRazorpayOrderPaymentsMock.mockResolvedValue([{
    id: "pay_1234567890abcdef", order_id: attempt.razorpay_order_id, amount: 19900, currency: "INR", status: "captured",
  }]);
  const query = {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: orderMock.mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [attempt], error: null }),
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockResolvedValue({ error: null }),
  };
  const orderQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: attempt.billing_order_id, status: "pending", amount_due_inr: 199, currency: "INR" }, error: null }),
  };
  serviceRpcMock.mockResolvedValue({ data: [{ disposition: "fulfilled" }], error: null });
  createServiceClientMock.mockReturnValue({
    from: vi.fn((table: string) => table === "billing_payment_attempts" ? query : orderQuery),
    rpc: serviceRpcMock,
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("scheduled Razorpay payment reconciliation", () => {
  it("rejects requests without the configured cron bearer secret", async () => {
    const response = await GET(request("wrong-secret"));
    expect(response.status).toBe(401);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("verifies captured payments with Razorpay and completes them through the idempotent RPC", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ scanned: 1, reconciled: 1, duplicateCaptures: 0 });
    expect(fetchRazorpayOrderMock).toHaveBeenCalledWith(expect.objectContaining({ orderId: attempt.razorpay_order_id }));
    expect(orderMock).toHaveBeenNthCalledWith(1, "last_reconciled_at", { ascending: true, nullsFirst: true });
    expect(orderMock).toHaveBeenNthCalledWith(2, "created_at", { ascending: true });
    expect(serviceRpcMock).toHaveBeenCalledWith("complete_billing_order", {
      p_razorpay_order_id: attempt.razorpay_order_id,
      p_razorpay_payment_id: "pay_1234567890abcdef",
      p_amount_paise: 19900,
      p_currency: "INR",
    });
  });

  it("leaves an order unchanged and records its inspection time when Razorpay has no captured payment", async () => {
    fetchRazorpayOrderMock.mockResolvedValue({ id: attempt.razorpay_order_id, amount: 19900, currency: "INR", status: "created", attempts: 0 });
    fetchRazorpayOrderPaymentsMock.mockResolvedValue([]);
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ unchanged: 1, reconciled: 0 });
    expect(serviceRpcMock).not.toHaveBeenCalled();
  });

  it("records duplicate captures for manual review without granting a second fulfilment", async () => {
    serviceRpcMock.mockResolvedValue({ data: [{ disposition: "duplicate_capture" }], error: null });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ duplicateCaptures: 1, manualReviewRequired: 1 });
  });

  it("defers an attempt whose fulfilment RPC fails without blocking the batch", async () => {
    serviceRpcMock.mockResolvedValue({ data: null, error: new Error("database unavailable") });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ scanned: 1, reconciled: 0, deferred: 1 });
  });

  it("continues to later attempts when an earlier provider lookup fails", async () => {
    const secondAttempt = { ...attempt, id: "attempt-id-2", billing_order_id: "billing-order-id-2" };
    const service = createServiceClientMock();
    const attemptsQuery = service.from("billing_payment_attempts");
    attemptsQuery.limit.mockResolvedValue({ data: [attempt, secondAttempt], error: null });
    fetchRazorpayOrderMock.mockRejectedValueOnce(new Error("provider unavailable"));
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ scanned: 2, deferred: 1, reconciled: 1 });
    expect(fetchRazorpayOrderMock).toHaveBeenCalledTimes(2);
    expect(serviceRpcMock).toHaveBeenCalledTimes(1);
  });
});
