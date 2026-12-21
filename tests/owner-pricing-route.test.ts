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

import { GET, POST } from "@/app/api/owner/pricing/route";

const ownerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function request(body?: unknown) {
  return new Request("https://example.test/api/owner/pricing", {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
  ownerMock.mockReturnValue(true);
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } }, error: null }), mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal2" }, error: null }) } },
  });
});

describe("owner pricing centre API", () => {
  it("rejects a cross-origin price mutation before reaching the database", async () => {
    sameOriginMock.mockReturnValue(false);
    const response = await POST(request({
      templateId: "tpl_biostudio_v1", durationDays: 30, priceInr: 250, reason: "Approved price update",
    }));
    expect(response.status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("rejects a non-owner before reading or changing pricing", async () => {
    ownerMock.mockReturnValue(false);
    const response = await POST(request({
      templateId: "tpl_biostudio_v1", durationDays: 30, priceInr: 250, reason: "Approved price update",
    }));
    expect(response.status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("rejects AAL1 direct reads and mutations before any service-role access", async () => {
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } }, error: null }),
        mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal1" }, error: null }) },
      },
    });
    expect((await GET()).status).toBe(403);
    expect((await POST(request({
      templateId: "tpl_biostudio_v1", durationDays: 30, priceInr: 250, reason: "Approved price update",
    }))).status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("validates the exact plan and reason before calling the owner-only RPC", async () => {
    const response = await POST(request({
      templateId: "tpl_biostudio_v1", durationDays: 14, priceInr: 250, reason: "Approved price update",
    }));
    expect(response.status).toBe(400);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("records a server-authenticated price change through the versioning RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ version_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", version_number: 2, previous_price_inr: 199, new_price_inr: 250 }],
      error: null,
    });
    createServiceClientMock.mockReturnValue({ rpc });
    const response = await POST(request({
      templateId: "tpl_biostudio_v1", durationDays: 30, priceInr: 250, reason: "Annual cost adjustment",
    }));
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("owner_update_commercial_plan_price", {
      p_actor_id: ownerId,
      p_template_id: "tpl_biostudio_v1",
      p_duration_days: 30,
      p_price_inr: 250,
      p_reason: "Annual cost adjustment",
    });
  });
});
