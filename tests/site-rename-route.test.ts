import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, sameOriginMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));

import { PATCH } from "@/app/api/sites/[siteId]/rename/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const updatedAt = "2026-12-25T12:00:00.000Z";
const context = { params: Promise.resolve({ siteId }) };

function makeRequest(body: unknown = { name: "New website name" }, options: { contentType?: string; origin?: string } = {}) {
  return new Request("https://example.test/api/sites/" + siteId + "/rename", {
    method: "PATCH",
    headers: {
      origin: options.origin ?? "https://example.test",
      "content-type": options.contentType ?? "application/json",
    },
    body: JSON.stringify(body),
  });
}

function configure(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
    rpc,
  });
  return rpc;
}

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
});

describe("My Sites rename route", () => {
  it("renames only through the owner-scoped database RPC and confirms the result", async () => {
    const rpc = configure({
      data: [{ site_id: siteId, name: "New website name", updated_at: updatedAt }],
      error: null,
    });
    const response = await PATCH(makeRequest(), context);
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("rename_site", { p_site_id: siteId, p_name: "New website name" });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({ ok: true, name: "New website name", updatedAt });
  });

  it("normalizes surrounding and repeated whitespace before saving", async () => {
    const rpc = configure({
      data: [{ site_id: siteId, name: "New website name", updated_at: updatedAt }],
      error: null,
    });
    await PATCH(makeRequest({ name: "  New   website name  " }), context);
    expect(rpc).toHaveBeenCalledWith("rename_site", { p_site_id: siteId, p_name: "New website name" });
  });

  it("rejects cross-origin requests before database access", async () => {
    sameOriginMock.mockReturnValue(false);
    const rpc = configure({ data: null, error: null });
    const response = await PATCH(makeRequest(), context);
    expect(response.status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("requires an authenticated account", async () => {
    const rpc = vi.fn();
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      rpc,
    });
    const response = await PATCH(makeRequest(), context);
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed, empty, oversized and control-character names", async () => {
    const rpc = configure({ data: null, error: null });
    for (const body of [{ name: "" }, { name: "  " }, { name: "x".repeat(81) }, { name: "bad\\nname" }, { name: "x", extra: true }]) {
      const response = await PATCH(makeRequest(body), context);
      expect(response.status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON request", async () => {
    const rpc = configure({ data: null, error: null });
    const response = await PATCH(makeRequest({ name: "New" }, { contentType: "text/plain" }), context);
    expect(response.status).toBe(415);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not report success when the database cannot find the owner's website", async () => {
    const rpc = configure({ data: null, error: { code: "P0002" } });
    const response = await PATCH(makeRequest(), context);
    expect(response.status).toBe(404);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("blocks rename while website deletion is pending", async () => {
    configure({ data: null, error: { code: "55000" } });
    const response = await PATCH(makeRequest(), context);
    expect(response.status).toBe(409);
  });

  it("rejects an unconfirmed database response", async () => {
    configure({ data: [{ site_id: siteId, name: "Different name", updated_at: updatedAt }], error: null });
    const response = await PATCH(makeRequest(), context);
    expect(response.status).toBe(503);
  });
});
