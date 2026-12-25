import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, sameOriginMock, ownerMock, fetchRefundMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  ownerMock: vi.fn(),
  fetchRefundMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/auth/require-owner", () => ({ isOwnerUserId: ownerMock }));
vi.mock("@/server/billing/razorpay", () => ({ fetchRazorpayRefund: fetchRefundMock, isRazorpayKeyId: (key: string | undefined, mode: string) => key === `rzp_${mode}_example123` }));

import { GET as listRefundsGET } from "@/app/api/owner/refunds/route";
import { POST as reviewPOST } from "@/app/api/owner/refunds/[refundId]/review/route";
import { POST as completePOST } from "@/app/api/owner/refunds/[refundId]/complete/route";

const ownerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const refundId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const context = { params: Promise.resolve({ refundId }) };

function request(path: string, body: unknown) {
  return new Request("https://example.test" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
  ownerMock.mockReturnValue(true);
  vi.stubEnv("RAZORPAY_MODE", "test");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_example123");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  fetchRefundMock.mockResolvedValue({ id: "rfnd_123456789", payment_id: "pay_123456789", amount: 19900, status: "processed" });
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } }, error: null }), mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal2" }, error: null }) } },
  });
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn()
      .mockResolvedValueOnce({ data: { amount_inr: 199, status: "approved", billing_order_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }, error: null })
      .mockResolvedValueOnce({ data: { razorpay_payment_id: "pay_123456789" }, error: null })
      .mockResolvedValueOnce({ data: { provider_mode: "test", captured_payment_id: "pay_123456789" }, error: null }),
  };
  createServiceClientMock.mockReturnValue({
    rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
    from: vi.fn().mockReturnValue(query),
  });
});

describe("owner refund review and completion routes", () => {
  it("requires MFA step-up before exposing customer refund records", async () => {
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } }, error: null }),
        mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal1" }, error: null }) },
      },
    });
    const response = await listRefundsGET(new Request("https://example.test/api/owner/refunds"));
    expect(response.status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("loads owner refund records after MFA step-up", async () => {
    const range = vi.fn().mockResolvedValue({ data: [{ id: refundId, billing_order_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", mobile_number: "+911234567890" }], error: null });
    const order = vi.fn().mockReturnValue({ order: vi.fn().mockReturnValue({ range }) });
    const select = vi.fn().mockReturnValue({ order });
    const purchaseQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({ data: [{ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", site_name_snapshot: "Customer Website", template_id: "tpl_biostudio_v1", duration_days: 30 }], error: null }),
    };
    createServiceClientMock.mockReturnValue({
      from: vi.fn((table: string) => table === "billing_refund_requests" ? { select } : purchaseQuery),
    });
    const response = await listRefundsGET(new Request("https://example.test/api/owner/refunds"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ refunds: [{ id: refundId }] });
  });

  it("rejects non-owner refund review", async () => {
    ownerMock.mockReturnValue(false);
    const response = await reviewPOST(request("/review", { decision: "approved" }), context);
    expect(response.status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("rejects cross-origin refund completion", async () => {
    sameOriginMock.mockReturnValue(false);
    const response = await completePOST(request("/complete", { refundReference: "rfnd_123456789" }), context);
    expect(response.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("blocks financial owner actions without MFA step-up assurance", async () => {
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } }, error: null }),
        mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal1" }, error: null }) },
      },
    });
    const response = await reviewPOST(request("/review", { decision: "approved" }), context);
    expect(response.status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("records the authenticated owner as actor in the atomic review RPC", async () => {
    const response = await reviewPOST(request("/review", {
      decision: "approved",
      note: "Approved after reviewing the customer request.",
    }), context);
    expect(response.status).toBe(200);
    expect(createServiceClientMock().rpc).toHaveBeenCalledWith("review_billing_refund", {
      p_refund_request_id: refundId,
      p_decision: "approved",
      p_review_note: "Approved after reviewing the customer request.",
      p_actor_id: ownerId,
    });
  });

  it("requires a customer-facing reason before rejecting a refund", async () => {
    const response = await reviewPOST(request("/review", { decision: "rejected", note: " " }), context);
    expect(response.status).toBe(400);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("does not report success when the database refuses a stale refund review", async () => {
    createServiceClientMock.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: false, error: null }),
    });
    const response = await reviewPOST(request("/review", { decision: "approved" }), context);
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ reviewed: false, error: expect.any(String) });
  });

  it("requires an approved request and records the provider reference with owner actor", async () => {
    const response = await completePOST(request("/complete", {
      refundReference: "rfnd_123456789",
    }), context);
    expect(response.status).toBe(200);
    expect(fetchRefundMock).toHaveBeenCalledWith({ credentials: { keyId: "rzp_test_example123", keySecret: "test-secret", mode: "test" }, paymentId: "pay_123456789", refundId: "rfnd_123456789" });
    expect(createServiceClientMock().rpc).toHaveBeenCalledWith("complete_billing_refund", {
      p_refund_request_id: refundId,
      p_refund_reference: "rfnd_123456789",
      p_amount_paise: 19900,
      p_actor_id: ownerId,
    });
  });

  it("allows a safe retry after completion when the provider reference is unchanged", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: { amount_inr: 199, status: "completed", billing_order_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }, error: null })
        .mockResolvedValueOnce({ data: { razorpay_payment_id: "pay_123456789" }, error: null })
        .mockResolvedValueOnce({ data: { provider_mode: "test", captured_payment_id: "pay_123456789" }, error: null }),
    };
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue(query), rpc });
    const response = await completePOST(request("/complete", { refundReference: "rfnd_123456789" }), context);
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("complete_billing_refund", {
      p_refund_request_id: refundId,
      p_refund_reference: "rfnd_123456789",
      p_amount_paise: 19900,
      p_actor_id: ownerId,
    });
  });

  it("does not record a refund while the provider reports it pending", async () => {
    fetchRefundMock.mockResolvedValue({ id: "rfnd_123456789", payment_id: "pay_123456789", amount: 19900, status: "pending" });
    const response = await completePOST(request("/complete", { refundReference: "rfnd_123456789" }), context);
    expect(response.status).toBe(409);
    expect(createServiceClientMock().rpc).not.toHaveBeenCalledWith("complete_billing_refund", expect.anything());
  });

  it("does not complete a refund when Razorpay returns a different payment or amount", async () => {
    fetchRefundMock.mockResolvedValue({ id: "rfnd_123456789", payment_id: "pay_another123", amount: 10000, status: "processed" });
    const response = await completePOST(request("/complete", { refundReference: "rfnd_123456789" }), context);
    expect(response.status).toBe(409);
    expect(createServiceClientMock().rpc).not.toHaveBeenCalledWith("complete_billing_refund", expect.anything());
  });

  it("rejects invalid refund decisions and references", async () => {
    const review = await reviewPOST(request("/review", { decision: "maybe" }), context);
    expect(review.status).toBe(400);
    const complete = await completePOST(request("/complete", { refundReference: "x" }), context);
    expect(complete.status).toBe(400);
  });
});
