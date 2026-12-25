import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, sameOriginMock, createRazorpayOrderMock, fetchOrderMock, fetchPaymentsMock, fetchOrdersByReceiptMock, readinessMock, customerRpcMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  createRazorpayOrderMock: vi.fn(),
  fetchOrderMock: vi.fn(),
  fetchPaymentsMock: vi.fn(),
  fetchOrdersByReceiptMock: vi.fn(),
  readinessMock: vi.fn(),
  customerRpcMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/sites/publication-readiness", () => ({ getSitePublicationReadiness: readinessMock }));
vi.mock("@/server/billing/razorpay", () => ({
  createRazorpayOrder: createRazorpayOrderMock,
  fetchRazorpayOrder: fetchOrderMock,
  fetchRazorpayOrderPayments: fetchPaymentsMock,
  fetchRazorpayOrdersByReceipt: fetchOrdersByReceiptMock,
  isRazorpayKeyId: (value: string | undefined, mode: "test" | "live") => typeof value === "string" && new RegExp("^rzp_" + mode + "_[A-Za-z0-9]+$").test(value),
}));

import { POST } from "@/app/api/billing/orders/route";

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const siteId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const requestKey = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const orderId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
function serviceClient(rpc: (name: string, args?: unknown) => Promise<unknown> = async () => ({ data: true, error: null }), attempts: unknown[] = []) {
  const modeUpdate = {
    eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }, error: null }),
  };
  const query = {
    select: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: attempts, error: null }),
    eq: vi.fn().mockResolvedValue({ data: attempts, error: null }),
    update: vi.fn().mockReturnValue(modeUpdate),
  };
  const routedRpc=vi.fn((name: string, args?: unknown) => {
    if(name==="billing_commercial_schema_status_v2" || name==="billing_centre_schema_status_v1") return Promise.resolve({data:true,error:null});
    return rpc(name,args);
  });
  return { from: vi.fn().mockReturnValue(query), rpc:routedRpc };
}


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
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "webhook-secret");
  sameOriginMock.mockReturnValue(true);
  readinessMock.mockResolvedValue({ checks: { savedDraftValid: true, mediaReferencesValid: true, publicationSchemaAvailable: true }, blockers: [] });
  customerRpcMock.mockReset().mockResolvedValue({
    data: [{
      order_id: orderId,
      site_id: siteId,
      amount_due_inr: 199,
      base_price_inr: 199,
      status: "pending",
      razorpay_order_id: null,
      discount_percent: 0,
      expires_at: "2099-12-21T12:20:00.000Z",
    }],
    error: null,
  });
  createClientMock.mockResolvedValue({
    from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
    rpc: customerRpcMock,
  });
  createRazorpayOrderMock.mockResolvedValue({ id: "order_1234567890abcdef" });
  fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "created", attempts: 0 });
  fetchPaymentsMock.mockResolvedValue([]);
  fetchOrdersByReceiptMock.mockResolvedValue([]);
  createServiceClientMock.mockReturnValue(serviceClient());
});

afterEach(() => vi.unstubAllEnvs());

describe("customer billing order API", () => {
  it("fails before creating a billing order when the durable payment-attempt migration is missing", async () => {
    const schemaQuery = {
      select: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: null, error: { code: "42P01" } }),
    };
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(schemaQuery), rpc: vi.fn() });
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: expect.stringContaining("No new checkout was created"),
    });
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests before creating a billing order", async () => {
    sameOriginMock.mockReturnValue(false);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("requires an authenticated customer", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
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

  it("rejects JSONP media types before creating a billing order", async () => {
    const response = await POST(request({ siteId, durationDays: 30, requestKey }, "application/jsonp"));
    expect(response.status).toBe(415);
    expect(createClientMock).toHaveBeenCalledOnce();
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("does not create a provider order when Test Mode credentials are missing", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_not-allowed");
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("keeps Live Mode checkout disabled until commercial approval is explicit", async () => {
    vi.stubEnv("RAZORPAY_MODE", "live");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_example123");
    vi.stubEnv("BILLING_LIVE_COMMERCIAL_APPROVED", "false");
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("authorised merchant") });
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });
  it("requires the mode-matched webhook secret before creating a payable order", async () => {
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "");
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("blocks a new checkout when saved media is not publishable", async () => {
    readinessMock.mockResolvedValue({
      checks: { savedDraftValid: true, mediaReferencesValid: false, publicationSchemaAvailable: true },
      blockers: ["One or more draft images are missing, inaccessible or do not belong to this website."],
    });
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ blockers: [expect.stringContaining("draft images")] });
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });
  it("allows renewal checkout for an already-published site when its unpublished draft media is invalid", async () => {
    readinessMock.mockResolvedValue({
      status:"published",
      checks:{savedDraftValid:true,mediaReferencesValid:false,publicationSchemaAvailable:true},
      blockers:["One or more draft images are missing."],
    });
    createServiceClientMock.mockReturnValue(serviceClient(vi.fn().mockResolvedValue({data:true,error:null}),[]));
    const response=await POST(request({siteId,durationDays:30,requestKey}));
    expect(response.status).toBe(201);
    expect(createRazorpayOrderMock).toHaveBeenCalledOnce();
  });

  it("allows Gym Manager subscription checkout without website publication or media readiness", async () => {
    readinessMock.mockResolvedValue({
      templateId: "tpl_gym_membership_manager_v1",
      status: "draft",
      checks: { savedDraftValid: true, mediaReferencesValid: false, publicationSchemaAvailable: false },
      blockers: ["Website publication is not required for the Gym Manager subscription."],
    });
    createServiceClientMock.mockReturnValue(serviceClient(vi.fn().mockResolvedValue({data:true,error:null}),[]));
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(201);
    expect(createRazorpayOrderMock).toHaveBeenCalledOnce();
  });

  it("rejects whitespace-padded Razorpay secrets before creating a local billing order", async () => {
    vi.stubEnv("RAZORPAY_KEY_SECRET", " test-secret ");
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("explains when a different publishing duration is already pending", async () => {
    customerRpcMock.mockResolvedValueOnce({ data: null, error: { code: "P0001" } });
    const response = await POST(request({ siteId, durationDays: 90, requestKey }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: expect.stringContaining("different publishing duration"),
    });
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("treats unexpected billing database errors as temporary service failures", async () => {
    customerRpcMock.mockResolvedValueOnce({ data: null, error: { code: "XX000" } });
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("serializes provider-order creation with a database checkout lease", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({ data: false, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc));
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(409);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    expect(serviceRpc).toHaveBeenCalledWith("claim_billing_order_checkout", { p_order_id: orderId });
  });

  it("reconciles a delayed capture from a rotated provider order before creating another checkout", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({ data: [{ order_id: orderId, disposition: "fulfilled" }], error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, [
      { razorpay_order_id: "order_previous123456", amount_inr: 199, currency: "INR",provider_mode:"test"},
    ]));
    fetchOrderMock.mockResolvedValue({ id: "order_previous123456", amount: 19900, currency: "INR", status: "paid", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([
      { id: "pay_previous123456", order_id: "order_previous123456", amount: 19900, currency: "INR", status: "captured" },
    ]);

    const response = await POST(request({ siteId, durationDays: 30, requestKey }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ status: "paid", paymentId: "pay_previous123456", publicationStatus: "pending" });
    expect(serviceRpc).toHaveBeenCalledWith("complete_billing_order", {
      p_razorpay_order_id: "order_previous123456",
      p_razorpay_payment_id: "pay_previous123456",
      p_amount_paise: 19900,
      p_currency: "INR",
    });
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("rejects a provider response for a different historical order before fulfilling or opening checkout", async () => {
    const rpc = vi.fn();
    createServiceClientMock.mockReturnValue(serviceClient(rpc, [
      { razorpay_order_id: "order_previous123456", amount_inr: 199, currency: "INR",provider_mode:"test"},
    ]));
    fetchOrderMock.mockResolvedValue({ id: "order_different123456", amount: 19900, currency: "INR", status: "paid", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_previous123456", order_id: "order_previous123456", amount: 19900, currency: "INR", status: "captured" }]);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(409);
    expect(rpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("checks every historical attempt after reconciling a capture and records a second capture", async () => {
    const attempts=[
      {razorpay_order_id:"order_previous111111",amount_inr:199,currency:"INR",provider_mode:"test"},
      {razorpay_order_id:"order_previous222222",amount_inr:199,currency:"INR",provider_mode:"test"},
    ];
    const serviceRpc=vi.fn()
      .mockResolvedValueOnce({data:[{order_id:orderId,disposition:"fulfilled"}],error:null})
      .mockResolvedValueOnce({data:[{order_id:orderId,disposition:"duplicate_capture"}],error:null})
      .mockResolvedValueOnce({data:[{disposition:"published",publication_version:1}],error:null});
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc,attempts));
    fetchOrderMock.mockImplementation(async ({orderId:providerId}: {orderId:string})=>({
      id:providerId,amount:19900,currency:"INR",status:"paid",attempts:1,
    }));
    fetchPaymentsMock.mockImplementation(async ({orderId:providerId}: {orderId:string})=>[{
      id:providerId.endsWith("111111")?"pay_capture111111":"pay_capture222222",
      order_id:providerId,amount:19900,currency:"INR",status:"captured",
    }]);
    const response=await POST(request({siteId,durationDays:30,requestKey}));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({status:"paid",manualReviewRequired:true,publicationStatus:"published"});
    expect(serviceRpc).toHaveBeenCalledTimes(3);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("reattaches one historical failed provider order instead of creating another payable order", async () => {
    const historicalOrderId="order_previous123456";
    const attempts=[{razorpay_order_id:historicalOrderId,amount_inr:199,currency:"INR",provider_mode:"test"}];
    const serviceRpc=vi.fn()
      .mockResolvedValueOnce({data:true,error:null})
      .mockResolvedValueOnce({data:"2099-12-21T12:20:00.000Z",error:null});
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc,attempts));
    fetchOrderMock.mockResolvedValue({id:historicalOrderId,amount:19900,currency:"INR",status:"attempted",attempts:1});
    fetchPaymentsMock.mockResolvedValue([{id:"pay_failed12345678",order_id:historicalOrderId,amount:19900,currency:"INR",status:"failed"}]);
    const response=await POST(request({siteId,durationDays:30,requestKey}));
    expect(response.status).toBe(201);
    expect(serviceRpc).toHaveBeenCalledWith("attach_razorpay_order",{p_order_id:orderId,p_razorpay_order_id:historicalOrderId});
    expect(serviceRpc).toHaveBeenCalledWith("extend_billing_checkout_expiry",expect.objectContaining({
      p_expected_razorpay_order_id:historicalOrderId,p_provider_order_status:"attempted",
    }));
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({orderId,razorpayOrderId:historicalOrderId});
  });

  it("recovers an unattached Razorpay order by its deterministic receipt", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({ data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, []));
    fetchOrdersByReceiptMock.mockResolvedValue([{
      id: "order_1234567890abcdef",
      amount: 19900,
      currency: "INR",
      status: "created",
      attempts: 0,
      receipt: orderId,
      notes: { billing_order_id: orderId, site_id: siteId },
    }]);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(201);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    expect(serviceRpc).toHaveBeenCalledWith("attach_razorpay_order", {
      p_order_id: orderId,
      p_razorpay_order_id: "order_1234567890abcdef",
    });
    await expect(response.json()).resolves.toMatchObject({
      orderId,
      razorpayOrderId: "order_1234567890abcdef",
      amount: 19900,
    });
  });

  it("refuses to reuse a provider receipt whose order metadata does not match", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({ data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, []));
    fetchOrdersByReceiptMock.mockResolvedValue([{
      id: "order_1234567890abcdef",
      amount: 19900,
      currency: "INR",
      status: "created",
      attempts: 0,
      receipt: orderId,
      notes: { billing_order_id: "ffffffff-ffff-4fff-8fff-ffffffffffff", site_id: siteId },
    }]);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(409);
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalledWith("attach_razorpay_order", expect.anything());
  });

  it("creates a provider order from the server-priced local billing order", async () => {
    createServiceClientMock.mockReturnValue(serviceClient(vi.fn().mockResolvedValue({ data: true, error: null }), []));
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

  it("extends a locally expired, never-attempted checkout and reuses the same provider order", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    const serviceRpc = vi.fn()
      .mockResolvedValueOnce({ data: "2099-12-21T12:20:00.000Z", error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, [{ razorpay_order_id: "order_1234567890abcdef", amount_inr: 199, currency: "INR",provider_mode:"test"}]));
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "created", attempts: 0 });
    fetchPaymentsMock.mockResolvedValue([]);
    createRazorpayOrderMock.mockResolvedValue({ id: "order_abcdef1234567890" });
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(201);
    expect(serviceRpc).toHaveBeenCalledWith("extend_billing_checkout_expiry", {
      p_order_id: orderId, p_expected_razorpay_order_id: "order_1234567890abcdef",
      p_provider_order_status: "created", p_provider_attempts: 0, p_all_attempts_failed: true,
    });
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      razorpayOrderId: "order_1234567890abcdef",
      expiresAt: "2099-12-21T12:20:00.000Z",
    });
  });

  it("does not release an expired order while a payment is authorised or unresolved", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    const serviceRpc = vi.fn();
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, [{ razorpay_order_id: "order_1234567890abcdef", amount_inr: 199, currency: "INR",provider_mode:"test"}]));
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "attempted", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_1234567890abcdef", order_id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "authorized" }]);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(409);
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("reports reconciliation failure instead of claiming an expired checkout was released", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    createServiceClientMock.mockReturnValue(serviceClient(vi.fn().mockResolvedValue({ data: null, error: { message: "database unavailable" } }), [{ razorpay_order_id: "order_1234567890abcdef", amount_inr: 199, currency: "INR",provider_mode:"test"}]));
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "created", attempts: 0 });
    fetchPaymentsMock.mockResolvedValue([]);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("existing checkout could not be safely extended") });
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("extends the same provider order only when every payment attempt is final-failed", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    const serviceRpc = vi.fn()
      .mockResolvedValueOnce({ data: "2099-12-21T12:20:00.000Z", error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, [{ razorpay_order_id: "order_1234567890abcdef", amount_inr: 199, currency: "INR",provider_mode:"test"}]));
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "attempted", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_1234567890abcdef", order_id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "failed" }]);
    createRazorpayOrderMock.mockResolvedValue({ id: "order_abcdef1234567890" });
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(201);
    expect(serviceRpc).toHaveBeenCalledWith("extend_billing_checkout_expiry", expect.objectContaining({
      p_provider_order_status: "attempted", p_provider_attempts: 1, p_all_attempts_failed: true,
    }));
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("reuses the existing provider order immediately when every payment attempt has final-failed", async () => {
    const clientRpc = vi.fn().mockResolvedValue({
      data: [{
        order_id: orderId, site_id: siteId, amount_due_inr: 199, base_price_inr: 199,
        status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0,
        expires_at: "2099-12-21T12:20:00.000Z",
      }],
      error: null,
    });
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: clientRpc,
    });
    const serviceRpc = vi.fn()
      .mockResolvedValueOnce({ data: "2099-12-21T12:40:00.000Z", error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, [{ razorpay_order_id: "order_1234567890abcdef", amount_inr: 199, currency: "INR",provider_mode:"test"}]));
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "attempted", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_failed12345678", order_id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "failed" }]);
    createRazorpayOrderMock.mockResolvedValue({ id: "order_abcdef1234567890" });

    const response = await POST(request({ siteId, durationDays: 30, requestKey }));

    expect(response.status).toBe(201);
    expect(serviceRpc).toHaveBeenCalledWith("extend_billing_checkout_expiry", {
      p_order_id: orderId,
      p_expected_razorpay_order_id: "order_1234567890abcdef",
      p_provider_order_status: "attempted",
      p_provider_attempts: 1,
      p_all_attempts_failed: true,
    });
    expect(fetchOrdersByReceiptMock).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      orderId,
      razorpayOrderId:"order_1234567890abcdef",
    });
  });

  it("does not trust an unsupported provider expiry status", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    const serviceRpc=vi.fn();
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc));
    fetchOrderMock.mockResolvedValue({id:"order_1234567890abcdef",amount:19900,currency:"INR",status:"expired",attempts:1});
    fetchPaymentsMock.mockResolvedValue([{id:"pay_failed12345678",order_id:"order_1234567890abcdef",amount:19900,currency:"INR",status:"failed"}]);
    const response=await POST(request({siteId,durationDays:30,requestKey}));
    expect(response.status).toBe(409);
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("does not release an expired provider order when its amount differs from the local order", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    const serviceRpc = vi.fn();
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, [{ razorpay_order_id: "order_1234567890abcdef", amount_inr: 199, currency: "INR",provider_mode:"test"}]));
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 29900, currency: "INR", status: "expired", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_failed12345678", order_id: "order_1234567890abcdef", amount: 29900, currency: "INR", status: "failed" }]);

    const response = await POST(request({ siteId, durationDays: 30, requestKey }));

    expect(response.status).toBe(409);
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("does not release an expired provider order when its payment-attempt history is incomplete", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    const serviceRpc = vi.fn();
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, []));
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "expired", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([]);

    const response = await POST(request({ siteId, durationDays: 30, requestKey }));

    expect(response.status).toBe(409);
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("does not release an expired order when a failed payment amount does not match", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    const serviceRpc = vi.fn();
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, [{ razorpay_order_id: "order_1234567890abcdef", amount_inr: 199, currency: "INR",provider_mode:"test"}]));
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "expired", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_failed12345678", order_id: "order_1234567890abcdef", amount: 29900, currency: "INR", status: "failed" }]);

    const response = await POST(request({ siteId, durationDays: 30, requestKey }));

    expect(response.status).toBe(409);
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("fulfils a provider-confirmed captured payment after local checkout expiry", async () => {
    createClientMock.mockResolvedValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId, email: "customer@example.test" } }, error: null }) },
      rpc: vi.fn().mockResolvedValue({ data: [{ order_id: orderId, site_id: siteId, amount_due_inr: 199,
      base_price_inr: 199, status: "pending", razorpay_order_id: "order_1234567890abcdef", discount_percent: 0, expires_at: "2020-01-01T00:00:00.000Z" }], error: null }),
    });
    fetchOrderMock.mockResolvedValue({ id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "paid", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_1234567890abcdef", order_id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "captured" }]);
    const serviceRpc = vi.fn().mockResolvedValue({ data: [{ order_id: orderId, disposition: "fulfilled" }], error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, [{ razorpay_order_id: "order_1234567890abcdef", amount_inr: 199, currency: "INR",provider_mode:"test"}]));
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({status:"paid",publicationStatus:"pending"});
    expect(serviceRpc).toHaveBeenCalledWith("complete_billing_order", {
      p_razorpay_order_id: "order_1234567890abcdef",
      p_razorpay_payment_id: "pay_1234567890abcdef",
      p_amount_paise: 19900,
      p_currency: "INR",
    });
  });

  it("logs safe provider rejection metadata without exposing credential material", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({ data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc));
    const providerError = Object.assign(new Error("provider rejected request"), {
      name: "RazorpayApiError",
      status: 401,
      providerCode: "BAD_REQUEST_ERROR",
    });
    createRazorpayOrderMock.mockRejectedValue(providerError);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const response = await POST(request({ siteId, durationDays: 30, requestKey }));
      expect(response.status).toBe(502);
      expect(errorSpy).toHaveBeenCalledWith("[billing.checkout] Razorpay order creation failed", expect.objectContaining({
        stage: "razorpay_order_create",
        errorName: "RazorpayApiError",
        providerStatus: 401,
        providerCode: "BAD_REQUEST_ERROR",
      }));
      const logged = JSON.stringify(errorSpy.mock.calls);
      expect(logged).not.toContain("test-secret");
      expect(logged).not.toContain("provider rejected request");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("preserves the local order after an ambiguous provider network failure", async () => {
    const serviceRpc = vi.fn().mockResolvedValue({ data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc));
    createRazorpayOrderMock.mockRejectedValue(new TypeError("network unavailable"));

    const response = await POST(request({ siteId, durationDays: 30, requestKey }));

    expect(response.status).toBe(503);
    expect(serviceRpc).not.toHaveBeenCalledWith("fail_billing_order", expect.anything());
    expect(serviceRpc).not.toHaveBeenCalledWith("attach_razorpay_order", expect.anything());
  });

  it("does not mark a provider-created order failed when Supabase attachment fails", async () => {
    const serviceRpc = vi.fn(async (name: string) => {
      if (name === "attach_razorpay_order") return { data: null, error: { code: "XX000" } };
      return { data: true, error: null };
    });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const response = await POST(request({ siteId, durationDays: 30, requestKey }));
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({
        error: expect.stringContaining("still syncing"),
      });
      expect(createRazorpayOrderMock).toHaveBeenCalledOnce();
      expect(serviceRpc).toHaveBeenCalledWith("attach_razorpay_order", {
        p_order_id: orderId,
        p_razorpay_order_id: "order_1234567890abcdef",
      });
      expect(serviceRpc).not.toHaveBeenCalledWith("fail_billing_order", expect.anything());
      const logged = JSON.stringify(errorSpy.mock.calls);
      expect(logged).not.toContain("test-secret");
      expect(logged).not.toContain("customer@example.test");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("rejects a streamed oversized body before the billing RPC", async () => {
    const response = await POST(request({ siteId, durationDays: 30, requestKey, extra: "x".repeat(5000) }));
    expect(response.status).toBe(413);
    const client = await createClientMock.mock.results[0].value;
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("does not return an orphaned provider order when attachment returns false without an RPC error", async () => {
    const serviceRpc = vi.fn(async (name: string) => name === "attach_razorpay_order"
      ? { data: false, error: null }
      : { data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, []));
    fetchOrdersByReceiptMock.mockResolvedValue([{
      id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "created",
      attempts: 0, receipt: orderId, notes: { billing_order_id: orderId, site_id: siteId },
    }]);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("safely reconciled") });
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("does not return a newly-created payable provider order when attachment returns false", async () => {
    const serviceRpc = vi.fn(async (name: string) => name === "attach_razorpay_order"
      ? { data: false, error: null }
      : { data: true, error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, []));
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("payment record is still syncing") });
    expect(createRazorpayOrderMock).toHaveBeenCalledOnce();
  });

  it("returns a structured paid result when a captured orphan receipt order is recovered", async () => {
    const serviceRpc = vi.fn(async (name: string) => {
      if (name === "attach_razorpay_order") return { data: true, error: null };
      if (name === "complete_billing_order") return { data: [{ disposition: "fulfilled" }], error: null };
      if (name === "publish_paid_site_snapshot") return { data: [{ disposition: "published", publication_version: 2 }], error: null };
      return { data: true, error: null };
    });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, []));
    fetchOrdersByReceiptMock.mockResolvedValue([{
      id: "order_1234567890abcdef", amount: 19900, currency: "INR", status: "paid",
      attempts: 1, receipt: orderId, notes: { billing_order_id: orderId, site_id: siteId },
    }]);
    fetchPaymentsMock.mockResolvedValue([{
      id: "pay_recovered123456", order_id: "order_1234567890abcdef",
      amount: 19900, currency: "INR", status: "captured",
    }]);

    const response = await POST(request({ siteId, durationDays: 30, requestKey }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      status: "paid", orderId, siteId, amountInr: 199,
      paymentId: "pay_recovered123456", publicationStatus: "published", publicationVersion: 2,
    });
    expect(serviceRpc).toHaveBeenCalledWith("publish_paid_site_snapshot", { p_site_id: siteId });
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });

  it("returns a structured paid result when historical capture is recovered during checkout", async () => {
    const attempts = [{ razorpay_order_id: "order_previous123456", amount_inr: 199, currency: "INR",provider_mode:"test"}];
    const serviceRpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ order_id: orderId, site_id: siteId, disposition: "fulfilled" }], error: null })
      .mockResolvedValueOnce({ data: [{ disposition: "published", publication_version: 1 }], error: null });
    createServiceClientMock.mockReturnValue(serviceClient(serviceRpc, attempts));
    fetchOrderMock.mockResolvedValue({ id: "order_previous123456", amount: 19900, currency: "INR", status: "paid", attempts: 1 });
    fetchPaymentsMock.mockResolvedValue([{ id: "pay_previous123456", order_id: "order_previous123456", amount: 19900, currency: "INR", status: "captured" }]);
    const response = await POST(request({ siteId, durationDays: 30, requestKey }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      status: "paid", orderId, siteId, amountInr: 199, paymentId: "pay_previous123456",
      publicationStatus: "published", publicationVersion: 1,
    });
    expect(createRazorpayOrderMock).not.toHaveBeenCalled();
  });
});
