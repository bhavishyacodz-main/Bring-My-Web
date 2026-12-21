import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, sameOriginMock, ownerMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  ownerMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/auth/require-owner", () => ({ isOwnerUserId: ownerMock }));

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
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } }, error: null }) },
  });
  createServiceClientMock.mockReturnValue({
    rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { amount_inr: 199, status: "approved" }, error: null }),
    }),
  });
});

describe("owner refund review and completion routes", () => {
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

  it("requires an approved request and records the provider reference with owner actor", async () => {
    const response = await completePOST(request("/complete", {
      refundReference: "rfnd_123456789",
    }), context);
    expect(response.status).toBe(200);
    expect(createServiceClientMock().rpc).toHaveBeenCalledWith("complete_billing_refund", {
      p_refund_request_id: refundId,
      p_refund_reference: "rfnd_123456789",
      p_amount_paise: 19900,
      p_actor_id: ownerId,
    });
  });

  it("rejects invalid refund decisions and references", async () => {
    const review = await reviewPOST(request("/review", { decision: "maybe" }), context);
    expect(review.status).toBe(400);
    const complete = await completePOST(request("/complete", { refundReference: "x" }), context);
    expect(complete.status).toBe(400);
  });
});
