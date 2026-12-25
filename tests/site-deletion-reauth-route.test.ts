import { beforeEach, describe, expect, it, vi } from "vitest";
import { readDeletionReauthToken } from "@/server/auth/deletion-reauth-token";

vi.mock("server-only", () => ({}));

const { createClientMock, sameOriginMock, cookiesMock, getAppOriginMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  cookiesMock: vi.fn(),
  getAppOriginMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));
vi.mock("@/server/auth/app-url", () => ({ getAppOrigin: getAppOriginMock }));

import { POST } from "@/app/api/sites/[siteId]/deletion/reauth/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ownerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function makeRequest(body: unknown = { action: "request" }) {
  return new Request("https://app.example.test/api/sites/" + siteId + "/deletion/reauth", {
    method: "POST",
    headers: { origin: "https://app.example.test", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SITE_DELETION_REAUTH_SECRET = "test-only-deletion-reauth-secret-which-is-long-enough";
  sameOriginMock.mockReturnValue(true);
  getAppOriginMock.mockReturnValue("https://app.example.test");
  cookiesMock.mockResolvedValue({ set: vi.fn() });
});

describe("Google website-deletion reauthentication route", () => {
  it("starts a fresh Google verification for the authenticated account and records a short-lived HttpOnly attempt", async () => {
    const signInWithOAuth = vi.fn().mockResolvedValue({ data: { url: "https://accounts.google.com/o/oauth2/auth?test=1" }, error: null });
    const cookieSet = vi.fn();
    cookiesMock.mockResolvedValue({ set: cookieSet });
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: ownerId, app_metadata: { provider: "google" }, identities: [{ provider: "google" }] } },
          error: null,
        }),
        signInWithOAuth,
      },
    });

    const response = await POST(makeRequest(), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ url: "https://accounts.google.com/o/oauth2/auth?test=1" });
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: expect.stringMatching(/^https:\/\/app\.example\.test\/auth\/callback\?site-deletion-reauth=/),
        queryParams: { prompt: "select_account", max_age: "0" },
      },
    });
    expect(cookieSet).toHaveBeenCalledWith("bmw_site_deletion_reauth", expect.any(String), expect.objectContaining({
      httpOnly: true, sameSite: "lax", path: "/auth/callback", maxAge: 300,
    }));
    expect(readDeletionReauthToken(cookieSet.mock.calls[0][1])).toMatchObject({
      action: "request", siteId, ownerId,
    });
  });

  it("rejects an account without a linked Google identity", async () => {
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId, app_metadata: { provider: "email" }, identities: [{ provider: "email" }] } }, error: null }),
        signInWithOAuth: vi.fn(),
      },
    });
    const response = await POST(makeRequest(), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(409);
  });

  it("rejects cross-origin requests before starting OAuth", async () => {
    sameOriginMock.mockReturnValue(false);
    const signInWithOAuth = vi.fn();
    createClientMock.mockResolvedValue({ auth: { getUser: vi.fn(), signInWithOAuth } });
    const response = await POST(makeRequest(), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(403);
    expect(signInWithOAuth).not.toHaveBeenCalled();
  });

  it("rejects an unsupported action", async () => {
    const response = await POST(makeRequest({ action: "delete-now" }), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(400);
    expect(createClientMock).not.toHaveBeenCalled();
  });
});
