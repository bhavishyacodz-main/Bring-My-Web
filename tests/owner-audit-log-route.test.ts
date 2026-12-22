import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, createServiceClientMock, ownerMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  ownerMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: createServiceClientMock }));
vi.mock("@/server/auth/require-owner", () => ({ isOwnerUserId: ownerMock }));

import { GET } from "@/app/api/owner/audit-log/route";

beforeEach(() => {
  vi.clearAllMocks();
  ownerMock.mockReturnValue(true);
  createClientMock.mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" } }, error: null }),
      mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal2" }, error: null }) },
    },
  });
});

describe("owner audit history API", () => {
  it("rejects unauthenticated and non-owner requests before service access", async () => {
    createClientMock.mockResolvedValueOnce({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    expect((await GET()).status).toBe(401);

    ownerMock.mockReturnValue(false);
    expect((await GET()).status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("requires MFA before reading the service-role audit table", async () => {
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" } }, error: null }),
        mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal1" }, error: null }) },
      },
    });
    expect((await GET()).status).toBe(403);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("returns only the newest 100 audit fields without exposing metadata", async () => {
    const limit = vi.fn().mockResolvedValue({ data: [{ id: "audit-1", action: "commercial_plan.price_updated" }], error: null });
    const order = vi.fn().mockReturnValue({ limit });
    const select = vi.fn().mockReturnValue({ order });
    createServiceClientMock.mockReturnValue({ from: vi.fn().mockReturnValue({ select }) });

    const response = await GET();
    expect(response.status).toBe(200);
    expect(select).toHaveBeenCalledWith("id,actor_id,action,target_type,target_id,reason,created_at");
    expect(order).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(limit).toHaveBeenCalledWith(100);
    expect(await response.json()).toEqual({ entries: [{ id: "audit-1", action: "commercial_plan.price_updated" }] });
  });
});
