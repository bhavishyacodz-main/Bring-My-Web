import { describe,expect,it,vi } from "vitest";
import { createHmac } from "node:crypto";
import { createRazorpayOrder,fetchRazorpayOrdersByReceipt,fetchRazorpayPayment,fetchRazorpayRefund,isRazorpayKeyId,isRazorpayLiveKeyId,isRazorpayTestKeyId,verifyRazorpayWebhookSignature } from "@/server/billing/razorpay";

describe("Razorpay Test Mode boundary",()=>{
  it("accepts only Test Mode key identifiers",()=>{
    expect(isRazorpayTestKeyId("rzp_test_123abc")).toBe(true);
    expect(isRazorpayTestKeyId("rzp_live_123abc")).toBe(false);
    expect(isRazorpayTestKeyId(undefined)).toBe(false);
    expect(isRazorpayLiveKeyId("rzp_live_123abc")).toBe(true);
    expect(isRazorpayKeyId("rzp_live_123abc","live")).toBe(true);
    expect(isRazorpayKeyId("rzp_test_123abc","live")).toBe(false);
  });
  it("verifies the exact raw webhook body using constant-time signature comparison",()=>{
    const raw='{"event":"payment.captured"}';
    const signature=createHmac("sha256","webhook-secret").update(raw).digest("hex");
    expect(verifyRazorpayWebhookSignature(raw,signature,"webhook-secret")).toBe(true);
    expect(verifyRazorpayWebhookSignature(raw+" ",signature,"webhook-secret")).toBe(false);
    expect(verifyRazorpayWebhookSignature(raw,"00","webhook-secret")).toBe(false);
  });
  it("creates a paise-denominated INR order and validates the provider response",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id:"order_1234567890abcdef",amount:19900,currency:"INR",status:"created",attempts:0,
    }),{status:200,headers:{"content-type":"application/json"}}));
    const order=await createRazorpayOrder({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      amountInr:199,receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      siteId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      billingOrderId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      fetcher,
    });
    expect(order.id).toBe("order_1234567890abcdef");
    const request=fetcher.mock.calls[0][1] as RequestInit;
    const requestBody = JSON.parse(String(request.body)) as Record<string, unknown>;
    expect(requestBody).toMatchObject({amount:19900,currency:"INR"});
    expect(requestBody).not.toHaveProperty("expire_by");
    expect(request.signal).toBeInstanceOf(AbortSignal);
    expect(request.signal?.aborted).toBe(false);
  });
  it("rejects INR amounts whose paise conversion is not a safe integer",async()=>{
    const fetcher=vi.fn();
    await expect(createRazorpayOrder({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      amountInr:Number.MAX_SAFE_INTEGER,receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      siteId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      billingOrderId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      fetcher:fetcher as unknown as typeof fetch,
    })).rejects.toThrow("Invalid Razorpay order details.");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("preserves safe Razorpay validation details for rejected order requests",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error:{
        code:"BAD_REQUEST_ERROR",
        field:"amount",
        reason:"input_validation_failed",
        source:"business",
        step:"payment_initiation",
        description:"The amount must be at least the minimum permitted value.",
      },
    }),{status:400,headers:{"content-type":"application/json"}}));
    await expect(createRazorpayOrder({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      amountInr:199,receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      siteId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      billingOrderId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      fetcher,
    })).rejects.toMatchObject({
      name:"RazorpayApiError",
      status:400,
      providerCode:"BAD_REQUEST_ERROR",
      providerField:"amount",
      providerReason:"input_validation_failed",
      providerSource:"business",
      providerStep:"payment_initiation",
      providerDescription:"The amount must be at least the minimum permitted value.",
    });
  });
  it("does not retain provider descriptions that may expose credential material",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error:{code:"BAD_REQUEST_ERROR",description:"Authorization secret rzp_test_123abc"},
    }),{status:400}));
    await expect(createRazorpayOrder({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      amountInr:199,receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      siteId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      billingOrderId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      fetcher,
    })).rejects.toMatchObject({
      name:"RazorpayApiError",
      providerDescription:null,
    });
  });
  it("recovers provider orders by unique receipt and validates their billing metadata",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({items:[{
      id:"order_1234567890abcdef",amount:19900,currency:"INR",status:"created",attempts:0,
      receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      notes:{billing_order_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",site_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"},
    }]}),{status:200}));
    const orders=await fetchRazorpayOrdersByReceipt({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",fetcher,
    });
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({id:"order_1234567890abcdef",receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"});
    expect(String(fetcher.mock.calls[0][0])).toContain("receipt=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  });
  it("fetches and validates the provider order before webhook fulfilment",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id:"order_1234567890abcdef",amount:19900,currency:"INR",status:"paid",attempts:1,
    }),{status:200,headers:{"content-type":"application/json"}}));
    const {fetchRazorpayOrder}=await import("@/server/billing/razorpay");
    const order=await fetchRazorpayOrder({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret"},
      orderId:"order_1234567890abcdef",fetcher,
    });
    expect(order.status).toBe("paid");
    expect(fetcher.mock.calls[0][0]).toBe("https://api.razorpay.com/v1/orders/order_1234567890abcdef");
    expect((fetcher.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });
  it("preserves safe provider diagnostics when order reconciliation is rejected",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error:{code:"BAD_REQUEST_ERROR",field:"key_id",reason:"authentication_failed",source:"gateway",step:"payment_authentication",description:"The API key is invalid."},
    }),{status:401}));
    const {fetchRazorpayOrder}=await import("@/server/billing/razorpay");
    await expect(fetchRazorpayOrder({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      orderId:"order_1234567890abcdef",fetcher,
    })).rejects.toMatchObject({
      name:"RazorpayApiError",status:401,providerCode:"BAD_REQUEST_ERROR",
      providerField:"key_id",providerReason:"authentication_failed",
    });
  });
  it("preserves safe provider diagnostics when payment-list reconciliation fails",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error:{code:"SERVER_ERROR",description:"Temporary provider outage."},
    }),{status:502}));
    const {fetchRazorpayOrderPayments}=await import("@/server/billing/razorpay");
    await expect(fetchRazorpayOrderPayments({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      orderId:"order_1234567890abcdef",fetcher,
    })).rejects.toMatchObject({
      name:"RazorpayApiError",status:502,providerCode:"SERVER_ERROR",
    });
  });
  it("rejects payment records returned for a different Razorpay order",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({items:[
      {id:"pay_123456789",order_id:"order_different123",amount:19900,currency:"INR",status:"failed"},
    ]}),{status:200}));
    const {fetchRazorpayOrderPayments}=await import("@/server/billing/razorpay");
    await expect(fetchRazorpayOrderPayments({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      orderId:"order_1234567890abcdef",fetcher,
    })).rejects.toThrow("mismatched order payment");
  });
  it("supports live credentials only when Live Mode is explicitly selected",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({id:"order_1234567890abcdef",amount:19900,currency:"INR",status:"created",attempts:0}),{status:200}));
    await expect(createRazorpayOrder({credentials:{keyId:"rzp_live_123abc",keySecret:"live-secret",mode:"live"},amountInr:199,receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",siteId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",billingOrderId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",fetcher})).resolves.toMatchObject({id:"order_1234567890abcdef"});
  });
  it("fetches a payment by ID and validates its order, amount, currency and state",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id:"pay_123456789",order_id:"order_123456789",amount:19900,currency:"INR",status:"refunded",
    }),{status:200}));
    const payment=await fetchRazorpayPayment({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      paymentId:"pay_123456789",fetcher,
    });
    expect(payment).toMatchObject({id:"pay_123456789",order_id:"order_123456789",amount:19900,currency:"INR",status:"refunded"});
    expect(fetcher.mock.calls[0][0]).toBe("https://api.razorpay.com/v1/payments/pay_123456789");
  });
  it("rejects a provider payment response with an invalid order reference",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id:"pay_123456789",order_id:"not-an-order",amount:19900,currency:"INR",status:"refunded",
    }),{status:200}));
    await expect(fetchRazorpayPayment({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},
      paymentId:"pay_123456789",fetcher,
    })).rejects.toThrow("could not be verified");
  });
  it("verifies a refund against the original Razorpay payment and INR currency",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({id:"rfnd_123456789",payment_id:"pay_123456789",amount:19900,currency:"INR",status:"processed"}),{status:200}));
    const refund=await fetchRazorpayRefund({credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},paymentId:"pay_123456789",refundId:"rfnd_123456789",fetcher});
    expect(refund).toMatchObject({id:"rfnd_123456789",payment_id:"pay_123456789",amount:19900,currency:"INR",status:"processed"});
    expect(fetcher.mock.calls[0][0]).toBe("https://api.razorpay.com/v1/payments/pay_123456789/refunds/rfnd_123456789");
  });
  it("rejects a refund response whose currency is not INR",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({id:"rfnd_123456789",payment_id:"pay_123456789",amount:19900,currency:"USD",status:"processed"}),{status:200}));
    await expect(fetchRazorpayRefund({credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret",mode:"test"},paymentId:"pay_123456789",refundId:"rfnd_123456789",fetcher})).rejects.toThrow("could not be verified");
  });
  it("refuses to create an order with a live key",async()=>{
    await expect(createRazorpayOrder({
      credentials:{keyId:"rzp_live_123abc",keySecret:"secret",mode:"test"},
      amountInr:199,receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      siteId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      billingOrderId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      fetcher:vi.fn() as unknown as typeof fetch,
    })).rejects.toThrow("Test Mode");
  });
});
