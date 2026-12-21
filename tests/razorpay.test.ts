import { describe,expect,it,vi } from "vitest";
import { createHmac } from "node:crypto";
import { createRazorpayOrder,isRazorpayTestKeyId,verifyRazorpayWebhookSignature } from "@/server/billing/razorpay";

describe("Razorpay Test Mode boundary",()=>{
  it("accepts only Test Mode key identifiers",()=>{
    expect(isRazorpayTestKeyId("rzp_test_123abc")).toBe(true);
    expect(isRazorpayTestKeyId("rzp_live_123abc")).toBe(false);
    expect(isRazorpayTestKeyId(undefined)).toBe(false);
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
      id:"order_1234567890abcdef",amount:19900,currency:"INR",status:"created",
    }),{status:200,headers:{"content-type":"application/json"}}));
    const order=await createRazorpayOrder({
      credentials:{keyId:"rzp_test_123abc",keySecret:"test-secret"},
      amountInr:199,receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      siteId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      billingOrderId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      fetcher,
    });
    expect(order.id).toBe("order_1234567890abcdef");
    const request=fetcher.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(request.body))).toMatchObject({amount:19900,currency:"INR"});
    expect(request.signal).toBeInstanceOf(AbortSignal);
    expect(request.signal?.aborted).toBe(false);
  });
  it("fetches and validates the provider order before webhook fulfilment",async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id:"order_1234567890abcdef",amount:19900,currency:"INR",status:"paid",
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
  it("refuses to create an order with a live key",async()=>{
    await expect(createRazorpayOrder({
      credentials:{keyId:"rzp_live_123abc",keySecret:"secret"},
      amountInr:199,receipt:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      siteId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      billingOrderId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      fetcher:vi.fn() as unknown as typeof fetch,
    })).rejects.toThrow("Test Mode");
  });
});
