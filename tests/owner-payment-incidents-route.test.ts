import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, isOwnerUserIdMock, hasOwnerStepUpMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  isOwnerUserIdMock: vi.fn(),
  hasOwnerStepUpMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/server/auth/require-owner", () => ({ isOwnerUserId: isOwnerUserIdMock }));
vi.mock("@/server/auth/owner-step-up", () => ({ hasOwnerStepUp: hasOwnerStepUpMock }));

import { GET } from "@/app/api/owner/payment-incidents/route";

const captures = [{
  payment_id: "pay_1234567890abcdef",
  attempt_id: "attempt-id",
  billing_order_id: "billing-order-id",
  amount_paise: 19900,
  currency: "INR",
  disposition: "duplicate_capture",
  created_at: "2026-12-25T10:00:00.000Z",
}];

function query(data: unknown) {
  const result = { data, error: null };
  const builder = {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(result),
    // Supabase query builders are thenable; the route awaits the related
    // order and attempt queries without adding a limit() call.
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  return builder;
}

beforeEach(() => {
  vi.clearAllMocks();
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "owner-id" } }, error: null }) },
  });
  isOwnerUserIdMock.mockReturnValue(true);
  hasOwnerStepUpMock.mockResolvedValue(true);
  const captureQuery = query(captures);
  const orderQuery = query([{ id: "billing-order-id", owner_id: "customer-id", site_id: "site-id", status: "paid", amount_due_inr: 199, currency: "INR" }]);
  const attemptQuery = query([{ id: "attempt-id", razorpay_order_id: "order_1234567890abcdef", provider_mode: "test", provider_status: "duplicate_capture" }]);
  createServiceClientMock.mockReturnValue({
    from: vi.fn((table: string) => table === "billing_payment_captures" ? captureQuery : table === "billing_orders" ? orderQuery : attemptQuery),
  });
});

afterEach(() => vi.restoreAllMocks());

describe("owner payment incident queue", () => {
  it("requires an authenticated owner and MFA step-up", async () => {
    isOwnerUserIdMock.mockReturnValue(false);
    const forbidden = await GET();
    expect(forbidden.status).toBe(403);

    isOwnerUserIdMock.mockReturnValue(true);
    hasOwnerStepUpMock.mockResolvedValue(false);
    const stepUpRequired = await GET();
    expect(stepUpRequired.status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("returns durable duplicate-capture context without exposing a write action", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      incidents: [{
        payment_id: "pay_1234567890abcdef",
        disposition: "duplicate_capture",
        order: { owner_id: "customer-id", status: "paid" },
        attempt: { provider_mode: "test", provider_status: "duplicate_capture" },
      }],
    });
  });

  it("does not return incident data when the payment ledger is unavailable", async () => {
    createServiceClientMock.mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: null, error: new Error("database unavailable") }),
      })),
    });
    const response = await GET();
    expect(response.status).toBe(503);
  });
});
