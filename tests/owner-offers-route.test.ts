import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, sameOriginMock, ownerMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(), createServiceClientMock: vi.fn(), sameOriginMock: vi.fn(), ownerMock: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/auth/require-owner", () => ({ isOwnerUserId: ownerMock }));
import { POST } from "@/app/api/owner/offers/route";

const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const customer = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const offer = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const payload = {
  ownerId: customer, siteId: null, templateId: "tpl_biostudio_v1", kind: "fixed",
  value: 99, startsAt: "2026-12-21T10:00:00.000Z", expiresAt: "2027-01-01T10:00:00.000Z",
  maxRedemptions: 1, reason: "Approved customer retention offer",
};
const request = (body: unknown) => new Request("https://example.test/api/owner/offers", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks(); sameOriginMock.mockReturnValue(true); ownerMock.mockReturnValue(true);
  createClientMock.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: actor } }, error: null }) } });
});

describe("owner customer offer API", () => {
  it("rejects cross-origin writes before service access", async () => {
    sameOriginMock.mockReturnValue(false);
    expect((await POST(request(payload))).status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });
  it("rejects non-owners", async () => {
    ownerMock.mockReturnValue(false);
    expect((await POST(request(payload))).status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });
  it("validates offer details before invoking the grant RPC", async () => {
    const response = await POST(request({ ...payload, value: 0 }));
    expect(response.status).toBe(400);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });
  it("grants a fixed-price offer and records an owner audit entry", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: offer, error: null });
    const insert = vi.fn().mockResolvedValue({ error: null });
    createServiceClientMock.mockReturnValue({ rpc, from: vi.fn().mockReturnValue({ insert }) });
    const response = await POST(request(payload));
    expect(response.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("grant_customer_fixed_price_offer", expect.objectContaining({
      p_owner_id: customer, p_template_id: "tpl_biostudio_v1", p_fixed_price_inr: 99, p_max_redemptions: 1,
    }));
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      actor_id: actor, action: "customer_offer.granted", target_id: offer,
    }));
  });
  it("deactivates an offer if its audit record cannot be written", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: offer, error: null });
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    createServiceClientMock.mockReturnValue({ rpc, from: vi.fn().mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: { message: "audit unavailable" } }), update }) });
    expect((await POST(request(payload))).status).toBe(503);
    expect(update).toHaveBeenCalledWith({ active: false });
  });
});
