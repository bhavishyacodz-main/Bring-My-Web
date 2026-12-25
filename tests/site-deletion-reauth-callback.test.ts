import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { createClientMock, getAppOriginMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  getAppOriginMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/server/auth/app-url", () => ({ getAppOrigin: getAppOriginMock }));

import { GET } from "@/app/auth/callback/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ownerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function callbackRequest(attempt: Record<string, unknown>) {
  const nonce = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const request = new NextRequest("https://app.example.test/auth/callback?code=oauth-code&site-deletion-reauth=" + nonce);
  request.cookies.set("bmw_site_deletion_reauth", JSON.stringify({ ...attempt, nonce }));
  return request;
}

beforeEach(() => {
  vi.clearAllMocks();
  getAppOriginMock.mockReturnValue("https://app.example.test");
});

describe("OAuth callback for website deletion recovery", () => {
  it("only requests deletion after fresh Google authentication for the original owner", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ site_id: siteId, status: "pending", requested_at: "2026-12-25T10:00:00Z", grace_until: "2027-01-24T10:00:00Z" }],
      error: null,
    });
    createClientMock.mockResolvedValue({
      auth: {
        exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId, app_metadata: { provider: "google" }, identities: [{ provider: "google" }] } }, error: null }),
        getClaims: vi.fn().mockResolvedValue({ data: { claims: { auth_time: Math.floor(Date.now() / 1000) } }, error: null }),
        signOut: vi.fn(),
      },
      rpc,
    });
    const startedAt = Math.floor(Date.now() / 1000) - 1;
    const response = await GET(callbackRequest({ action: "request", siteId, ownerId, startedAt }));
    expect(response.headers.get("location")).toBe("https://app.example.test/dashboard?deletion-recovery=requested");
    expect(rpc).toHaveBeenCalledWith("request_site_deletion", { p_site_id: siteId });
    expect(response.headers.get("set-cookie")).toContain("bmw_site_deletion_reauth=");
  });

  it("signs out and refuses to mutate when Google returns a different account", async () => {
    const rpc = vi.fn();
    const signOut = vi.fn();
    createClientMock.mockResolvedValue({
      auth: {
        exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", app_metadata: { provider: "google" }, identities: [{ provider: "google" }] } }, error: null }),
        getClaims: vi.fn().mockResolvedValue({ data: { claims: { auth_time: Math.floor(Date.now() / 1000) } }, error: null }),
        signOut,
      },
      rpc,
    });
    const response = await GET(callbackRequest({ action: "cancel", siteId, ownerId, startedAt: Math.floor(Date.now() / 1000) - 1 }));
    expect(response.headers.get("location")).toContain("deletion_reauth_account_mismatch");
    expect(signOut).toHaveBeenCalledOnce();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not accept a stale authentication event but preserves the valid session", async () => {
    const rpc = vi.fn();
    const signOut = vi.fn();
    createClientMock.mockResolvedValue({
      auth: {
        exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId, app_metadata: { provider: "google" }, identities: [{ provider: "google" }] } }, error: null }),
        getClaims: vi.fn().mockResolvedValue({ data: { claims: { auth_time: Math.floor(Date.now() / 1000) - 3600 } }, error: null }),
        signOut,
      },
      rpc,
    });
    const response = await GET(callbackRequest({ action: "cancel", siteId, ownerId, startedAt: Math.floor(Date.now() / 1000) - 3600 }));
    expect(response.headers.get("location")).toContain("deletion-error=verification_expired");
    expect(rpc).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("preserves the session and reports temporary verification outages", async () => {
    const rpc = vi.fn();
    const signOut = vi.fn();
    createClientMock.mockResolvedValue({
      auth: {
        exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId, app_metadata: { provider: "google" }, identities: [{ provider: "google" }] } }, error: null }),
        getClaims: vi.fn().mockResolvedValue({ data: { claims: null }, error: { status: 503 } }),
        signOut,
      },
      rpc,
    });
    const response = await GET(callbackRequest({ action: "cancel", siteId, ownerId, startedAt: Math.floor(Date.now() / 1000) - 1 }));
    expect(response.headers.get("location")).toContain("deletion-error=verification_unavailable");
    expect(rpc).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });
});
