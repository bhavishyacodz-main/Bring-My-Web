import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, sameOriginMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));

import { DELETE as cancelDeletion, POST as requestDeletion } from "@/app/api/sites/[siteId]/deletion/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const context = { params: Promise.resolve({ siteId }) };
const requestRow = {
  site_id: siteId,
  status: "pending",
  requested_at: "2026-12-21T00:00:00.000Z",
  grace_until: "2027-01-20T00:00:00.000Z",
  already_pending: false,
};

function request(method: "POST" | "DELETE" = "POST") {
  return new Request("https://example.test/api/sites/" + siteId + "/deletion", {
    method, headers: { origin: "https://example.test" },
  });
}

function configure(rpcResult: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(rpcResult);
  createClientMock.mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }),
      getClaims: vi.fn().mockResolvedValue({ data: { claims: { auth_time: Math.floor(Date.now() / 1000) } }, error: null }),
    },
    rpc,
  });
  return rpc;
}

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
});

describe("site deletion request route contracts", () => {
  it("creates a pending request and returns its recovery deadline without deleting data", async () => {
    const rpc = configure({ data: [requestRow], error: null });
    const response = await requestDeletion(request(), context);
    expect(response.status).toBe(202);
    expect(rpc).toHaveBeenCalledWith("request_site_deletion", { p_site_id: siteId });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({
      ok: true, status: "pending", graceUntil: requestRow.grace_until, alreadyPending: false,
    });
  });

  it("treats duplicate pending requests idempotently without resetting the recovery window", async () => {
    const rpc = configure({ data: [{ ...requestRow, already_pending: true }], error: null });
    const response = await requestDeletion(request(), context);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ alreadyPending: true, graceUntil: requestRow.grace_until });
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("does not disclose or create a deletion request for another owner's site", async () => {
    const rpc = configure({ data: null, error: { code: "P0002" } });
    const response = await requestDeletion(request(), context);
    expect(response.status).toBe(404);
    expect(rpc).toHaveBeenCalledWith("request_site_deletion", { p_site_id: siteId });
  });

  it("rejects cross-origin mutations before calling the database", async () => {
    sameOriginMock.mockReturnValue(false);
    const rpc = configure({ data: [requestRow], error: null });
    const response = await requestDeletion(request(), context);
    expect(response.status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cancels a pending request during the recovery window", async () => {
    const rpc = configure({ data: true, error: null });
    const response = await cancelDeletion(request("DELETE"), context);
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("cancel_site_deletion", { p_site_id: siteId });
    await expect(response.json()).resolves.toEqual({ ok: true, status: "cancelled" });
  });

  it("returns conflict when there is no cancellable request or the recovery window has expired", async () => {
    configure({ data: false, error: null });
    const response = await cancelDeletion(request("DELETE"), context);
    expect(response.status).toBe(409);
  });

  it("maps an expired recovery window to conflict", async () => {
    configure({ data: null, error: { code: "55000" } });
    const response = await cancelDeletion(request("DELETE"), context);
    expect(response.status).toBe(409);
  });

  it("requires a recent authentication event before requesting deletion", async () => {
    const rpc = vi.fn();
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }),
        getClaims: vi.fn().mockResolvedValue({ data: { claims: { auth_time: Math.floor(Date.now() / 1000) - 3600 } }, error: null }),
      }, rpc,
    });
    const response = await requestDeletion(request(), context);
    expect(response.status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("also requires recent authentication before cancelling a request", async () => {
    const rpc = vi.fn();
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }),
        getClaims: vi.fn().mockResolvedValue({ data: { claims: { auth_time: Math.floor(Date.now() / 1000) - 3600 } }, error: null }),
      }, rpc,
    });
    const response = await cancelDeletion(request("DELETE"), context);
    expect(response.status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("requires an authenticated owner", async () => {
    const rpc = vi.fn();
    createClientMock.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
        getClaims: vi.fn().mockResolvedValue({ data: { claims: { auth_time: Math.floor(Date.now() / 1000) } }, error: null }),
      }, rpc,
    });
    const response = await requestDeletion(request(), context);
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
});
