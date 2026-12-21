import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, sameOriginMock, ownerMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(), createServiceClientMock: vi.fn(), sameOriginMock: vi.fn(), ownerMock: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/auth/require-owner", () => ({ isOwnerUserId: ownerMock }));
import { POST } from "@/app/api/owner/trials/route";

const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const customer = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const site = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const entitlement = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const payload = { ownerId: customer, siteId: site, reason: "Approved first-launch customer trial" };
const request = (body: unknown) => new Request("https://example.test/api/owner/trials", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
  ownerMock.mockReturnValue(true);
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: actor } }, error: null }) },
  });
});

describe("owner complimentary trial API", () => {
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
  it("validates customer, website and approval reason", async () => {
    expect((await POST(request({ ...payload, reason: "short" }))).status).toBe(400);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });
  it("grants 24-hour access and records the owner audit", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ entitlement_id: entitlement, starts_at: "2026-12-21T10:00:00Z", expires_at: "2026-12-22T10:00:00Z" }], error: null });
    const insert = vi.fn().mockResolvedValue({ error: null });
    createServiceClientMock.mockReturnValue({ rpc, from: vi.fn().mockReturnValue({ insert }) });
    const response = await POST(request(payload));
    expect(response.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("grant_customer_complimentary_trial", { p_owner_id: customer, p_site_id: site });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      actor_id: actor, action: "customer_trial.granted", target_id: entitlement,
      metadata: expect.objectContaining({ duration_hours: 24 }),
    }));
  });
  it("expires the grant if the audit record fails", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ entitlement_id: entitlement, starts_at: "2026-12-21T10:00:00Z", expires_at: "2026-12-22T10:00:00Z" }], error: null });
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    createServiceClientMock.mockReturnValue({ rpc, from: vi.fn().mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: { message: "audit unavailable" } }), update }) });
    expect((await POST(request(payload))).status).toBe(503);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ expires_at: expect.any(String) }));
  });
});
