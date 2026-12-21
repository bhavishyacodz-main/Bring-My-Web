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
  createClientMock.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: actor } }, error: null }), mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal2" }, error: null }) } } });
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
  it("requires JSON content and rejects oversized declared bodies", async () => {
    const nonJson = new Request("https://example.test/api/owner/offers", {
      method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(payload),
    });
    expect((await POST(nonJson)).status).toBe(415);
    const oversized = new Request("https://example.test/api/owner/offers", {
      method: "POST", headers: { "content-type": "application/json", "content-length": "4097" }, body: "{}",
    });
    expect((await POST(oversized)).status).toBe(413);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });
  it("grants a fixed-price offer through the atomic owner-and-audit RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: offer, error: null });
    createServiceClientMock.mockReturnValue({ rpc });
    const response = await POST(request(payload));
    expect(response.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("owner_grant_customer_plan_offer", expect.objectContaining({
      p_actor_id: actor, p_owner_id: customer, p_template_id: "tpl_biostudio_v1",
      p_is_fixed_price: true, p_value: 99, p_max_redemptions: 1,
      p_reason: "Approved customer retention offer",
    }));
  });
  it("does not report success when the atomic grant-and-audit RPC fails", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: "P0001", message: "audit failed" } });
    createServiceClientMock.mockReturnValue({ rpc });
    expect((await POST(request(payload))).status).toBe(409);
  });
  it("passes percentage offers through the same atomic audit RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: offer, error: null });
    createServiceClientMock.mockReturnValue({ rpc });
    const response = await POST(request({ ...payload, kind: "percent", value: 20 }));
    expect(response.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("owner_grant_customer_plan_offer", expect.objectContaining({
      p_actor_id: actor, p_is_fixed_price: false, p_value: 20,
    }));
  });
});
