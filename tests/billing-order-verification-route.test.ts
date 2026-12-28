import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, sameOriginMock, fetchOrderMock, fetchPaymentsMock, keyIdMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  fetchOrderMock: vi.fn(),
  fetchPaymentsMock: vi.fn(),
  keyIdMock: vi.fn((value: string | undefined, mode: "test" | "live") => typeof value === "string" && value.startsWith(`rzp_${mode}_`)),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/billing/razorpay", () => ({
  fetchRazorpayOrder: fetchOrderMock,
  fetchRazorpayOrderPayments: fetchPaymentsMock,
  isRazorpayKeyId: keyIdMock,
}));

import { POST } from "@/app/api/billing/orders/[orderId]/verify/route";

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const orderId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const siteId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const providerOrderId = "order_1234567890abcdef";
const paymentId = "pay_1234567890abcdef";

function request() {
  return new Request(`https://example.test/api/billing/orders/${orderId}/verify`, { method: "POST" });
}

function context() { return { params: Promise.resolve({ orderId }) }; }

function orderQuery(order: Record<string, unknown> | null = {
  id: orderId, owner_id: userId, site_id: siteId, status: "pending", amount_due_inr: 199, currency: "INR",
  razorpay_order_id: providerOrderId, razorpay_payment_id: null, paid_at: null, expires_at: "2020-01-01T00:00:00.000Z",
}) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: order, error: null }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RAZORPAY_MODE", "test");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_example123");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  sameOriginMock.mockReturnValue(true);
  const query = orderQuery();
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
    from: vi.fn().mockReturnValue(query),
  });
  fetchOrderMock.mockResolvedValue({ id: providerOrderId, amount: 19900, currency: "INR", status: "paid", attempts: 1 });
  fetchPaymentsMock.mockResolvedValue([{ id: paymentId, order_id: providerOrderId, amount: 19900, currency: "INR", status: "captured" }]);
  const defaultAttemptQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: [{ razorpay_order_id: providerOrderId, amount_inr: 199, currency: "INR", provider_mode: "test" }], error: null }) };
  createServiceClientMock.mockReturnValue({
    from: vi.fn().mockReturnValue(defaultAttemptQuery),
    rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, disposition: "fulfilled" }], error: null }),
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("authenticated billing order verification", () => {
  it("rejects cross-origin requests before reading the order", async () => {
    sameOriginMock.mockReturnValue(false);
    const response = await POST(request(), context());
    expect(response.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("requires an authenticated customer", async () => {
    createClientMock.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) } });
    const response = await POST(request(), context());
    expect(response.status).toBe(401);
  });

  it("fulfils only a provider-confirmed matching captured payment", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ order_id: orderId, disposition: "fulfilled" }], error: null });
    const attemptQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: [{ razorpay_order_id: providerOrderId, amount_inr: 199, currency: "INR", provider_mode: "test" }], error: null }) };
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(attemptQuery), rpc });
    const response = await POST(request(), context());
    expect(response.status).toBe(200);
    expect(fetchOrderMock).toHaveBeenCalledWith({ credentials: { keyId: "rzp_test_example123", keySecret: "test-secret", mode: "test" }, orderId: providerOrderId });
    expect(rpc).toHaveBeenCalledWith("complete_billing_order", {
      p_razorpay_order_id: providerOrderId, p_razorpay_payment_id: paymentId, p_amount_paise: 19900, p_currency: "INR",
    });
    await expect(response.json()).resolves.toMatchObject({ status: "paid", orderId, siteId, amountInr: 199 });
  });

  it("does not fulfil a captured payment with a mismatched amount", async () => {
    fetchPaymentsMock.mockResolvedValue([{ id: paymentId, order_id: providerOrderId, amount: 20000, currency: "INR", status: "captured" }]);
    const response = await POST(request(), context());
    expect(response.status).toBe(503);
    expect(createServiceClientMock).toHaveBeenCalledOnce();
    expect(createServiceClientMock.mock.results[0].value.rpc).not.toHaveBeenCalled();
  });

  it("does not treat an unresolved provider attempt as a failed payment", async () => {
    fetchOrderMock.mockResolvedValue({ id: providerOrderId, amount: 19900, currency: "INR", status: "attempted", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: paymentId, order_id: providerOrderId, amount: 19900, currency: "INR", status: "authorized" }]);
    const response = await POST(request(), context());
    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ status: "awaiting_confirmation" });
    expect(createServiceClientMock).toHaveBeenCalledOnce();
    expect(createServiceClientMock.mock.results[0].value.rpc).not.toHaveBeenCalled();
  });

  it("lets the customer resume the same unattempted order immediately after dismissing checkout", async () => {
    const query = orderQuery({
      id: orderId, owner_id: userId, site_id: siteId, status: "pending", amount_due_inr: 199, currency: "INR",
      razorpay_order_id: providerOrderId, expires_at: new Date(Date.now() + 60_000).toISOString(),
    });
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
      from: vi.fn().mockReturnValue(query),
    });
    fetchOrderMock.mockResolvedValue({ id: providerOrderId, amount: 19900, currency: "INR", status: "created", attempts: 0 });
    fetchPaymentsMock.mockResolvedValue([]);
    const response = await POST(request(), context());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "not_started", orderId });
    expect(createServiceClientMock.mock.results[0].value.rpc).not.toHaveBeenCalled();
  });

  it("does not invite a retry when a previous reference still has an authorized payment", async () => {
    const old = "order_previous123456";
    const attempts = [old, providerOrderId].map(razorpay_order_id => ({
      razorpay_order_id, amount_inr: 199, currency: "INR", provider_mode: "test",
    }));
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: attempts, error: null }) };
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(query), rpc: vi.fn() });
    fetchOrderMock.mockImplementation(async ({ orderId: id }) => ({
      id, amount: 19900, currency: "INR", status: id === old ? "attempted" : "created", attempts: id === old ? 1 : 0,
    }));
    fetchPaymentsMock.mockImplementation(async ({ orderId: id }) => id === old
      ? [{ id: paymentId, order_id: old, amount: 19900, currency: "INR", status: "authorized" }] : []);
    const response = await POST(request(), context());
    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ status: "awaiting_confirmation" });
  });

  it("marks an expired provider order with zero attempts as safely retryable", async () => {
    fetchOrderMock.mockResolvedValue({ id: providerOrderId, amount: 19900, currency: "INR", status: "created", attempts: 0 });
    fetchPaymentsMock.mockResolvedValue([]);
    const response = await POST(request(), context());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ status: "retryable", orderId });
    expect(createServiceClientMock).toHaveBeenCalledOnce();
    expect(createServiceClientMock.mock.results[0].value.rpc).not.toHaveBeenCalled();
  });
  it("marks a provider order retryable immediately after every attempt has failed", async () => {
    fetchOrderMock.mockResolvedValue({ id: providerOrderId, amount: 19900, currency: "INR", status: "attempted", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: paymentId, order_id: providerOrderId, amount: 19900, currency: "INR", status: "failed" }]);
    const response = await POST(request(), context());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ status: "retryable", orderId });
    expect(createServiceClientMock.mock.results[0].value.rpc).not.toHaveBeenCalled();
  });

  it("does not trust a provider order state outside the documented lifecycle", async () => {
    fetchOrderMock.mockResolvedValue({ id: providerOrderId, amount: 19900, currency: "INR", status: "expired", attempts: 0 });
    fetchPaymentsMock.mockResolvedValue([]);
    const response = await POST(request(), context());
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ status: "manual_review" });
    expect(createServiceClientMock.mock.results[0].value.rpc).not.toHaveBeenCalled();
  });

  it("reconciles a delayed capture from a rotated provider order after the active reference was cleared", async () => {
    const query = orderQuery({ id: orderId, owner_id: userId, site_id: siteId, status: "pending", amount_due_inr: 199, currency: "INR",
      razorpay_order_id: null, razorpay_payment_id: null, paid_at: null, expires_at: "2020-01-01T00:00:00.000Z" });
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
      from: vi.fn().mockReturnValue(query),
    });
    const attempts = [{ razorpay_order_id: "order_previous123456", amount_inr: 199, currency: "INR", provider_mode: "test" }];
    const attemptQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: attempts, error: null }) };
    const rpc = vi.fn().mockResolvedValue({ data: [{ order_id: orderId, disposition: "fulfilled" }], error: null });
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(attemptQuery), rpc });
    fetchOrderMock.mockResolvedValue({ id: "order_previous123456", amount: 19900, currency: "INR", status: "paid", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_previous123456", order_id: "order_previous123456", amount: 19900, currency: "INR", status: "captured" }]);

    const response = await POST(request(), context());

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("complete_billing_order", {
      p_razorpay_order_id: "order_previous123456", p_razorpay_payment_id: "pay_previous123456",
      p_amount_paise: 19900, p_currency: "INR",
    });
    await expect(response.json()).resolves.toMatchObject({ status: "paid", paymentId: "pay_previous123456" });
  });

  it("does not report a duplicate capture as a successful entitlement", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ order_id: orderId, disposition: "duplicate_capture" }], error: null });
    const attemptQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: [{ razorpay_order_id: providerOrderId, amount_inr: 199, currency: "INR", provider_mode: "test" }], error: null }) };
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(attemptQuery), rpc });
    const response = await POST(request(), context());
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ status: "manual_review", disposition: "duplicate_capture" });
  });

  it("returns refunded orders without querying the provider or granting access", async () => {
    const query = orderQuery({
      id:orderId,owner_id:userId,site_id:siteId,status:"refunded",amount_due_inr:199,currency:"INR",
      razorpay_order_id:providerOrderId,razorpay_payment_id:paymentId,paid_at:null,expires_at:"2020-01-01T00:00:00.000Z",
    });
    createClientMock.mockResolvedValue({
      auth:{getUser:vi.fn().mockResolvedValue({data:{user:{id:userId}},error:null})},
      from:vi.fn().mockReturnValue(query),
    });
    const response=await POST(request(),context());
    expect(response.status).toBe(200);
    expect(fetchOrderMock).not.toHaveBeenCalled();
    expect(createServiceClientMock).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({status:"refunded",orderId});
  });

  it("checks all historical attempts and preserves the original purchase when an extra capture needs review", async () => {
    const secondOrderId="order_previous123456";
    const secondPaymentId="pay_previous123456";
    const attempts=[
      {razorpay_order_id:providerOrderId,amount_inr:199,currency:"INR",provider_mode:"test"},
      {razorpay_order_id:secondOrderId,amount_inr:199,currency:"INR",provider_mode:"test"},
    ];
    const attemptQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockResolvedValue({data:attempts,error:null}),
    };
    const rpc=vi.fn()
      .mockResolvedValueOnce({data:[{order_id:orderId,disposition:"fulfilled"}],error:null})
      .mockResolvedValueOnce({data:[{order_id:orderId,disposition:"duplicate_capture"}],error:null})
      .mockResolvedValueOnce({data:[{disposition:"published",publication_version:1}],error:null});
    createServiceClientMock.mockReturnValue({from:vi.fn().mockReturnValue(attemptQuery),rpc});
    fetchOrderMock.mockImplementation(async ({orderId:id}:{orderId:string})=>({
      id,amount:19900,currency:"INR",status:"paid",attempts:1,
    }));
    fetchPaymentsMock.mockImplementation(async ({orderId:id}:{orderId:string})=>[{
      id:id===providerOrderId?paymentId:secondPaymentId,
      order_id:id,amount:19900,currency:"INR",status:"captured",
    }]);

    const response=await POST(request(),context());
    expect(response.status).toBe(200);
    expect(fetchOrderMock).toHaveBeenCalledTimes(2);
    expect(fetchPaymentsMock).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc).toHaveBeenLastCalledWith("publish_paid_site_snapshot", { p_site_id: siteId });
    await expect(response.json()).resolves.toMatchObject({ status: "paid", manualReviewRequired: true, duplicateCaptureDetected: true });
  });

  it("returns an already-paid order without creating another entitlement", async () => {
    const query = orderQuery({ id: orderId, site_id: siteId, status: "paid", amount_due_inr: 199, currency: "INR", paid_at: "2026-12-22T10:00:00Z" });
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
      from: vi.fn().mockReturnValue(query),
    });
    const response = await POST(request(), context());
    expect(response.status).toBe(200);
    expect(fetchOrderMock).not.toHaveBeenCalled();
    expect(createServiceClientMock).toHaveBeenCalledOnce();
    expect(createServiceClientMock.mock.results[0].value.rpc).toHaveBeenCalledWith("publish_paid_site_snapshot", { p_site_id: siteId });
    await expect(response.json()).resolves.toMatchObject({ status: "paid", orderId, siteId });
  });

  it("keeps the legitimate purchase fulfilled when a second capture needs separate review", async () => {
    fetchPaymentsMock.mockResolvedValue([
      { id: paymentId, order_id: providerOrderId, amount: 19900, currency: "INR", status: "captured" },
      { id: "pay_2234567890abcdef", order_id: providerOrderId, amount: 19900, currency: "INR", status: "captured" },
    ]);
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ order_id: orderId, site_id: siteId, disposition: "fulfilled" }], error: null })
      .mockResolvedValueOnce({ data: [{ order_id: orderId, site_id: siteId, disposition: "duplicate_capture" }], error: null })
      .mockResolvedValueOnce({ data: [{ disposition: "already_published", publication_version: 1 }], error: null });
    const attemptQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: [{ razorpay_order_id: providerOrderId, amount_inr: 199, currency: "INR", provider_mode: "test" }], error: null }) };
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(attemptQuery), rpc });
    const response = await POST(request(), context());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      status: "paid", orderId, siteId, paymentId,
      publicationStatus: "already_published",
      manualReviewRequired: true,
      duplicateCaptureDetected: true,
    });
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc).toHaveBeenLastCalledWith("publish_paid_site_snapshot", { p_site_id: siteId });
  });
});
