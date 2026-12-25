import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createServiceClientMock, fetchRazorpayOrderMock, fetchRazorpayOrderPaymentsMock, fetchRazorpayPaymentMock, fetchRazorpayRefundMock, testKeyMock, verifySignatureMock } = vi.hoisted(() => ({
  createServiceClientMock: vi.fn(),
  fetchRazorpayOrderMock: vi.fn(),
  fetchRazorpayOrderPaymentsMock: vi.fn(),
  fetchRazorpayPaymentMock: vi.fn(),
  fetchRazorpayRefundMock: vi.fn(),
  testKeyMock: vi.fn(),
  verifySignatureMock: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/server/billing/razorpay", () => ({
  fetchRazorpayOrder: fetchRazorpayOrderMock,
  fetchRazorpayOrderPayments: fetchRazorpayOrderPaymentsMock,
  fetchRazorpayPayment: fetchRazorpayPaymentMock,
  fetchRazorpayRefund: fetchRazorpayRefundMock,
  isRazorpayKeyId: testKeyMock,
  verifyRazorpayWebhookSignature: verifySignatureMock,
}));

import { POST } from "@/app/api/billing/razorpay/webhook/route";

const rawEvent = JSON.stringify({
  event: "payment.captured",
  payload: {
    payment: {
      entity: {
        id: "pay_1234567890abcdef",
        order_id: "order_1234567890abcdef",
        amount: 19900,
        currency: "INR",
        status: "captured",
      },
    },
  },
});

const rawRefundEvent = JSON.stringify({
  entity: "event",
  event: "refund.processed",
  contains: ["refund", "payment"],
  payload: {
    refund: {
      entity: {
        id: "rfnd_1234567890abcdef",
        payment_id: "pay_1234567890abcdef",
        amount: 19900,
        currency: "INR",
        status: "processed",
      },
    },
    payment: { entity: { id: "pay_1234567890abcdef" } },
  },
});

function request(body = rawEvent) {
  return new Request("https://example.test/api/billing/razorpay/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-razorpay-signature": "a".repeat(64) },
    body,
  });
}

function paymentAttemptLookup(mode: string = "test") {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { provider_mode: mode }, error: null }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_example123");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "webhook-secret");
  testKeyMock.mockImplementation((keyId: string | undefined, mode: "test" | "live") => typeof keyId === "string" && keyId.startsWith(`rzp_${mode}_`));
  verifySignatureMock.mockReturnValue(true);
  fetchRazorpayOrderMock.mockResolvedValue({
    id: "order_1234567890abcdef",
    amount: 19900,
    currency: "INR",
    status: "paid",
  });
  fetchRazorpayOrderPaymentsMock.mockResolvedValue([{
    id:"pay_1234567890abcdef",
    order_id:"order_1234567890abcdef",
    amount:19900,
    currency:"INR",
    status:"captured",
  }]);
  fetchRazorpayPaymentMock.mockResolvedValue({
    id:"pay_1234567890abcdef",
    order_id:"order_1234567890abcdef",
    amount:19900,
    currency:"INR",
    status:"refunded",
  });
  fetchRazorpayRefundMock.mockResolvedValue({
    id: "rfnd_1234567890abcdef",
    payment_id: "pay_1234567890abcdef",
    amount: 19900,
    currency: "INR",
    status: "processed",
  });
  createServiceClientMock.mockReturnValue({
    from: vi.fn().mockImplementation(() => paymentAttemptLookup(process.env.RAZORPAY_MODE ?? "test")),
    rpc: vi.fn().mockImplementation(async (name: string) => name === "publish_paid_site_snapshot" ? { data: [{ disposition: "published", publication_version: 1 }], error: null } : { data: [{ order_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", site_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", disposition: "fulfilled" }], error: null }),
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("Razorpay captured-payment webhook", () => {
  it("refuses to run when Test Mode webhook credentials are not configured", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_not-allowed");
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(verifySignatureMock).not.toHaveBeenCalled();
  });

  it("rejects whitespace-padded provider and webhook secrets before signature verification", async () => {
    vi.stubEnv("RAZORPAY_KEY_SECRET", " test-secret ");
    const providerSecretResponse = await POST(request());
    expect(providerSecretResponse.status).toBe(503);
    expect(verifySignatureMock).not.toHaveBeenCalled();

    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", " webhook-secret ");
    const webhookSecretResponse = await POST(request());
    expect(webhookSecretResponse.status).toBe(503);
    expect(verifySignatureMock).not.toHaveBeenCalled();
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("accepts live webhook credentials only when Live Mode is explicitly selected", async () => {
    vi.stubEnv("RAZORPAY_MODE", "live");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_example123");
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(fetchRazorpayOrderMock).toHaveBeenCalledWith(expect.objectContaining({
      credentials: { keyId: "rzp_live_example123", keySecret: "test-secret", mode: "live" },
    }));
  });

  it("rejects a webhook with an invalid raw-body signature", async () => {
    verifySignatureMock.mockReturnValue(false);
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(fetchRazorpayOrderMock).not.toHaveBeenCalled();
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("rejects a captured payment whose provider order amount does not match", async () => {
    fetchRazorpayOrderMock.mockResolvedValue({
      id: "order_1234567890abcdef",
      amount: 20000,
      currency: "INR",
      status: "paid",
    });
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("acknowledges failed payments without granting access or calling fulfilment", async () => {
    const failedEvent = JSON.stringify({
      entity: "event",
      event: "payment.failed",
      payload: { payment: { entity: { id: "pay_1234567890abcdef", status: "failed" } } },
    });

    const response = await POST(request(failedEvent));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, ignored: true });
    expect(fetchRazorpayOrderMock).not.toHaveBeenCalled();
    expect(fetchRazorpayRefundMock).not.toHaveBeenCalled();
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("fulfils only after signature and provider order checks succeed", async () => {
    const rpc = vi.fn().mockImplementation(async (name: string) => name === "publish_paid_site_snapshot" ? { data: [{ disposition: "published", publication_version: 1 }], error: null } : { data: [{ order_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", site_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", disposition: "fulfilled" }], error: null });
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(paymentAttemptLookup()), rpc });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(fetchRazorpayOrderMock).toHaveBeenCalledWith({
      credentials: { keyId: "rzp_test_example123", keySecret: "test-secret", mode: "test" },
      orderId: "order_1234567890abcdef",
    });
    expect(rpc).toHaveBeenCalledWith("complete_billing_order", {
      p_razorpay_order_id: "order_1234567890abcdef",
      p_razorpay_payment_id: "pay_1234567890abcdef",
      p_amount_paise: 19900,
      p_currency: "INR",
    });
  });

  it("acknowledges a duplicate capture only after recording it for manual reconciliation", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ order_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", disposition: "duplicate_capture" }], error: null });
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(paymentAttemptLookup()), rpc });
    const response = await POST(request());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ received: true, reconciled: false, manualReviewRequired: true, disposition: "duplicate_capture" });
  });

  it("does not acknowledge a captured payment when the fulfilment RPC returns no billing row", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(paymentAttemptLookup()), rpc });
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Payment fulfilment is temporarily unavailable." });
  });

  it("reconciles only a provider-verified full refund for the matching approved request", async () => {
    const attemptQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { billing_order_id:"order-row-id",amount_inr:199,currency:"INR",provider_mode:"test" },
        error:null,
      }),
    };
    const orderQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "order-row-id", owner_id: "owner-id", amount_due_inr: 199, status: "paid", razorpay_payment_id:"pay_1234567890abcdef" },
        error: null,
      }),
    };
    const refundRequestQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "refund-request-id", owner_id: "owner-id", amount_inr: 199, status: "approved" },
        error: null,
      }),
    };
    const approvalAuditQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { actor_id: "operator-user-id" },
        error: null,
      }),
    };
    const rpc = vi.fn()
      .mockResolvedValueOnce({data:true,error:null})
      .mockResolvedValueOnce({data:"reconciled",error:null});
    const service = {
      from: vi.fn((table: string) => {
        if (table === "billing_payment_attempts") return attemptQuery;
        if (table === "billing_orders") return orderQuery;
        if (table === "billing_refund_requests") return refundRequestQuery;
        return approvalAuditQuery;
      }),
      rpc,
    };
    createServiceClientMock.mockReturnValue(service);

    const response = await POST(request(rawRefundEvent));

    expect(response.status).toBe(200);
    expect(fetchRazorpayPaymentMock).toHaveBeenCalledWith({
      credentials:{keyId:"rzp_test_example123",keySecret:"test-secret",mode:"test"},
      paymentId:"pay_1234567890abcdef",
    });
    expect(fetchRazorpayRefundMock).toHaveBeenCalledWith({
      credentials: { keyId: "rzp_test_example123", keySecret: "test-secret", mode: "test" },
      paymentId: "pay_1234567890abcdef",
      refundId: "rfnd_1234567890abcdef",
    });
    expect(rpc).toHaveBeenCalledWith("complete_billing_refund", {
      p_refund_request_id: "refund-request-id",
      p_refund_reference: "rfnd_1234567890abcdef",
      p_amount_paise: 19900,
      p_actor_id: "operator-user-id",
    });
    expect(rpc).toHaveBeenCalledWith("record_provider_refund_event", {
      p_refund_id:"rfnd_1234567890abcdef",
      p_payment_id:"pay_1234567890abcdef",
      p_razorpay_order_id:"order_1234567890abcdef",
      p_amount_paise:19900,
      p_currency:"INR",
      p_approved_in_app:true,
    });
    expect(await response.json()).toMatchObject({ received: true, reconciled: true, disposition:"reconciled" });
  });

  it("reconciles a provider-confirmed full refund even when no approved request exists", async () => {
    const attemptQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockResolvedValue({
        data:{billing_order_id:"order-row-id",amount_inr:199,currency:"INR",provider_mode:"test"},
        error:null,
      }),
    };
    const orderQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockResolvedValue({
        data:{id:"order-row-id",owner_id:"owner-id",amount_due_inr:199,status:"paid",razorpay_payment_id:"pay_1234567890abcdef"},
        error:null,
      }),
    };
    const refundRequestQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockResolvedValue({
        data:{id:"refund-request-id",owner_id:"owner-id",amount_inr:199,status:"pending"},
        error:null,
      }),
    };
    const rpc=vi.fn().mockResolvedValue({data:"manual_review_required",error:null});
    createServiceClientMock.mockReturnValue({
      from:vi.fn((table:string)=>table==="billing_payment_attempts"?attemptQuery:table==="billing_orders"?orderQuery:refundRequestQuery),
      rpc,
    });
    const response=await POST(request(rawRefundEvent));
    expect(response.status).toBe(200);
    expect(fetchRazorpayRefundMock).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("record_provider_refund_event",{
      p_refund_id:"rfnd_1234567890abcdef",
      p_payment_id:"pay_1234567890abcdef",
      p_razorpay_order_id:"order_1234567890abcdef",
      p_amount_paise:19900,
      p_currency:"INR",
      p_approved_in_app:false,
    });
    await expect(response.json()).resolves.toMatchObject({
      received:true,reconciled:false,manualReviewRequired:true,disposition:"manual_review_required",
    });
  });

  it("maps a refund to its attempt when it arrives before capture attaches the payment ID", async () => {
    const attemptQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockResolvedValue({
        data:{billing_order_id:"order-row-id",amount_inr:199,currency:"INR",provider_mode:"test"},
        error:null,
      }),
    };
    const orderQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockResolvedValue({
        data:{id:"order-row-id",owner_id:"owner-id",amount_due_inr:199,status:"pending",razorpay_payment_id:null},
        error:null,
      }),
    };
    const refundRequestQuery={
      select:vi.fn().mockReturnThis(),
      eq:vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockResolvedValue({data:null,error:null}),
    };
    const rpc=vi.fn().mockResolvedValue({data:"manual_review_required",error:null});
    createServiceClientMock.mockReturnValue({
      from:vi.fn((table:string)=>table==="billing_payment_attempts"?attemptQuery:table==="billing_orders"?orderQuery:refundRequestQuery),
      rpc,
    });
    const response=await POST(request(rawRefundEvent));
    expect(response.status).toBe(200);
    expect(fetchRazorpayPaymentMock).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("record_provider_refund_event",{
      p_refund_id:"rfnd_1234567890abcdef",
      p_payment_id:"pay_1234567890abcdef",
      p_razorpay_order_id:"order_1234567890abcdef",
      p_amount_paise:19900,
      p_currency:"INR",
      p_approved_in_app:false,
    });
    await expect(response.json()).resolves.toMatchObject({
      received:true,reconciled:false,manualReviewRequired:true,disposition:"manual_review_required",
    });
  });

  it("does not fulfil a captured-payment webhook after the provider reports a refund", async () => {
    fetchRazorpayOrderPaymentsMock.mockResolvedValue([{
      id:"pay_1234567890abcdef",
      order_id:"order_1234567890abcdef",
      amount:19900,
      currency:"INR",
      status:"refunded",
    }]);
    const response=await POST(request());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      received:true,reconciled:false,manualReviewRequired:true,disposition:"refund_already_processed",
    });
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("asks Razorpay to retry when publication returns a non-success disposition", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ order_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", site_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", disposition: "fulfilled" }], error: null })
      .mockResolvedValueOnce({ data: [{ disposition: "pending" }], error: null });
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(paymentAttemptLookup()), rpc });
    const response = await POST(request());
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: expect.stringContaining("Website publication is being retried"),
    });
    expect(rpc).toHaveBeenCalledWith("publish_paid_site_snapshot", {
      p_site_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    });
  });

  it("rejects an oversized webhook before provider or database work", async () => {
    const response = await POST(request(JSON.stringify({ event: "payment.captured", extra: "x".repeat(130 * 1024) })));
    expect(response.status).toBe(413);
    expect(fetchRazorpayOrderMock).not.toHaveBeenCalled();
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });
});
