import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  createClientMock, sameOriginMock, ownsSiteMock, listAssetsMock, getAssetUrlMock,
  deleteAssetMock, publicAssetMock, publicClientMock,
} = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  ownsSiteMock: vi.fn(),
  listAssetsMock: vi.fn(),
  getAssetUrlMock: vi.fn(),
  deleteAssetMock: vi.fn(),
  publicAssetMock: vi.fn(),
  publicClientMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/media/site-assets", () => ({
  ownsSite: ownsSiteMock,
  listSiteAssets: listAssetsMock,
  getSiteAssetUrl: getAssetUrlMock,
  deleteSiteAsset: deleteAssetMock,
  SITE_MEDIA_MAX_BYTES: 3 * 1024 * 1024,
  SITE_MEDIA_INPUT_MAX_BYTES: 20 * 1024 * 1024,
  SITE_MEDIA_PAGE_SIZE: 100,
  SITE_MEDIA_TYPES: ["image/jpeg", "image/png", "image/webp", "image/avif"],
}));
vi.mock("@/server/sites/public-site", () => ({ getPublicSiteAsset: publicAssetMock }));
vi.mock("@/server/sites/public-supabase-client", () => ({ createPublicSupabaseClient: publicClientMock }));

import { GET as mediaListGET } from "@/app/api/sites/[siteId]/assets/route";
import { POST as mediaCleanupPOST } from "@/app/api/sites/[siteId]/assets/cleanup/route";
import { DELETE as mediaDelete, GET as mediaAssetGET } from "@/app/api/sites/[siteId]/assets/[assetId]/route";
import { GET as privateImageGET } from "@/app/api/sites/[siteId]/assets/[assetId]/image/route";
import { GET as publicAssetGET } from "@/app/api/public/sites/[siteId]/assets/[assetId]/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const assetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const userId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const context = { params: Promise.resolve({ siteId, assetId }) };

function request(path: string, method = "GET") {
  return new Request("https://example.test" + path, {
    method,
    headers: method === "DELETE" ? { origin: "https://example.test" } : undefined,
  });
}

function deleteClient(options: { draft?: unknown; historical?: unknown[] } = {}) {
  const sitesQuery = {
    select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(),
  };
  sitesQuery.select.mockReturnValue(sitesQuery);
  sitesQuery.eq.mockReturnValue(sitesQuery);
  sitesQuery.maybeSingle.mockResolvedValue({ data: { draft_content: options.draft ?? {} }, error: null });
  const historyQuery = {
    select: vi.fn(), eq: vi.fn(), contains: vi.fn(), limit: vi.fn(),
  };
  historyQuery.select.mockReturnValue(historyQuery);
  historyQuery.eq.mockReturnValue(historyQuery);
  historyQuery.contains.mockReturnValue(historyQuery);
  historyQuery.limit.mockResolvedValue({ data: options.historical ?? [], error: null });
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
    from: vi.fn((table: string) => table === "sites" ? sitesQuery : historyQuery),
  });
  return { sitesQuery, historyQuery };
}

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
  ownsSiteMock.mockResolvedValue(true);
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
  });
});

describe("site media route contracts", () => {
  it("rejects out-of-range media pagination offsets before querying the library", async () => {
    const response = await mediaListGET(request("/api/sites/" + siteId + "/assets?offset=1000001"), {
      params: Promise.resolve({ siteId }),
    });
    expect(response.status).toBe(400);
    expect(listAssetsMock).not.toHaveBeenCalled();
  });

  it("keeps media listing read-only when deletion reservations exist", async () => {
    const storageRemove = vi.fn();
    const listClient = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
      rpc: vi.fn().mockImplementation((name: string) => Promise.resolve(name === "get_site_storage_usage"
        ? { data: [{ used_bytes: 0, limit_bytes: 52428800, scope: "website", plan_template_id: null, plan_duration_days: null }], error: null }
        : { data: [{ asset_id: assetId, deletion_token: "token", bucket_id: "site-media", object_path: siteId + "/" + assetId + "/image.png" }], error: null })),
      storage: { from: vi.fn(() => ({ remove: storageRemove })) },
    };
    createClientMock.mockResolvedValue(listClient);
    listAssetsMock.mockResolvedValue({ assets: [], nextOffset: null });
    const response = await mediaListGET(request("/api/sites/" + siteId + "/assets"), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(200);
    expect(storageRemove).not.toHaveBeenCalled();
    expect(listClient.rpc).toHaveBeenCalledWith("list_site_asset_deletion_reservations", { p_site_id: siteId });
  });

  it("requires same-origin authenticated mutation to retry pending media cleanup", async () => {
    sameOriginMock.mockReturnValue(false);
    const response = await mediaCleanupPOST(request("/api/sites/" + siteId + "/assets/cleanup", "POST"), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("limits each media cleanup retry to a bounded batch", async () => {
    const reservations = Array.from({ length: 25 }, (_, index) => {
      const id = "dddddddd-dddd-4ddd-8ddd-" + String(index).padStart(12, "0");
      return { asset_id: id, deletion_token: "token-" + index, bucket_id: "site-media", object_path: siteId + "/" + id + "/image.png" };
    });
    const remove = vi.fn().mockResolvedValue({ error: null });
    let listCalls = 0;
    const rpc = vi.fn().mockImplementation((name: string) => {
      if (name === "list_site_asset_deletion_reservations") {
        listCalls += 1;
        return Promise.resolve({ data: listCalls === 1 ? reservations : reservations.slice(20), error: null });
      }
      return Promise.resolve({ data: true, error: null });
    });
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
      rpc,
      storage: { from: vi.fn(() => ({ remove })) },
    });
    const response = await mediaCleanupPOST(request("/api/sites/" + siteId + "/assets/cleanup", "POST"), { params: Promise.resolve({ siteId }) });
    expect(response.status).toBe(200);
    expect(remove).toHaveBeenCalledTimes(20);
    await expect(response.json()).resolves.toEqual({ ok: true, cleanupPending: 5 });
  });

  it("rejects malformed site IDs before querying media ownership", async () => {
    const response = await mediaListGET(request("/api/sites/not-a-uuid/assets"), {
      params: Promise.resolve({ siteId: "not-a-uuid" }),
    });
    expect(response.status).toBe(400);
    expect(ownsSiteMock).not.toHaveBeenCalled();
  });

  it("rejects malformed site or asset IDs before private media lookups", async () => {
    const invalidContext = { params: Promise.resolve({ siteId, assetId: "not-a-uuid" }) };
    const assetResponse = await mediaAssetGET(request("/api/sites/" + siteId + "/assets/not-a-uuid"), invalidContext);
    const imageResponse = await privateImageGET(request("/api/sites/" + siteId + "/assets/not-a-uuid/image"), invalidContext);
    expect(assetResponse.status).toBe(400);
    expect(imageResponse.status).toBe(400);
    expect(getAssetUrlMock).not.toHaveBeenCalled();
    expect(ownsSiteMock).not.toHaveBeenCalled();
  });

  it("rejects malformed identifiers before attempting media deletion", async () => {
    const invalidAssetContext = { params: Promise.resolve({ siteId, assetId: "not-a-uuid" }) };
    const invalidAssetResponse = await mediaDelete(request("/api/sites/" + siteId + "/assets/not-a-uuid", "DELETE"), invalidAssetContext);
    const invalidSiteContext = { params: Promise.resolve({ siteId: "not-a-uuid", assetId }) };
    const invalidSiteResponse = await mediaDelete(request("/api/sites/not-a-uuid/assets/" + assetId, "DELETE"), invalidSiteContext);
    expect(invalidAssetResponse.status).toBe(400);
    expect(invalidSiteResponse.status).toBe(400);
    expect(ownsSiteMock).not.toHaveBeenCalled();
    expect(deleteAssetMock).not.toHaveBeenCalled();
  });

  it("scopes individual asset URL lookup to the authenticated owner", async () => {
    getAssetUrlMock.mockResolvedValue({ id: assetId, signedUrl: "https://storage.test/private" });
    const response = await mediaAssetGET(request("/api/sites/" + siteId + "/assets/" + assetId), context);
    expect(response.status).toBe(200);
    expect(getAssetUrlMock).toHaveBeenCalledWith(expect.anything(), siteId, userId, assetId);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("returns stable authenticated image endpoints without signing every asset", async () => {
    const listClient = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
      rpc: vi.fn().mockImplementation((name: string) => Promise.resolve(name === "get_site_storage_usage" ? { data: [{ used_bytes: 0, limit_bytes: 52428800, scope: "website", plan_template_id: null, plan_duration_days: null }], error: null } : { data: [], error: null })),
    };
    createClientMock.mockResolvedValue(listClient);
    listAssetsMock.mockResolvedValue({
      assets: [{ id: assetId, object_path: siteId + "/" + assetId + "/image.webp" }],
      nextOffset: 100,
    });
    const response = await mediaListGET(request("/api/sites/" + siteId + "/assets?offset=0"), { params: Promise.resolve({ siteId }) });
    const body = await response.json() as { assets: Array<{ signedUrl: string }>; nextOffset: number | null };
    expect(response.status).toBe(200);
    expect(listAssetsMock).toHaveBeenCalledWith(listClient, siteId, 0, 100);
    expect(body.assets[0].signedUrl).toBe("/api/sites/" + siteId + "/assets/" + assetId + "/image");
    expect(body.nextOffset).toBe(100);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("issues public image redirects with a five-minute signed URL and no-referrer policy", async () => {
    publicAssetMock.mockResolvedValue({
      objectPath: siteId + "/" + assetId + "/image.webp",
      mimeType: "image/webp",
      altText: "Hero",
    });
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: "https://storage.test/public-signed" }, error: null });
    publicClientMock.mockReturnValue({ storage: { from: vi.fn(() => ({ createSignedUrl })) } });
    const response = await publicAssetGET(request("/api/public/sites/" + siteId + "/assets/" + assetId), { params: Promise.resolve({ siteId, assetId }) });
    expect(response.status).toBe(307);
    expect(createSignedUrl).toHaveBeenCalledWith(siteId + "/" + assetId + "/image.webp", 300);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("location")).toBe("https://storage.test/public-signed");
  });

  it("does not mint a signed URL when the public asset resolver denies access", async () => {
    publicAssetMock.mockResolvedValue(null);
    const createSignedUrl = vi.fn();
    publicClientMock.mockReturnValue({ storage: { from: vi.fn(() => ({ createSignedUrl })) } });
    const response = await publicAssetGET(
      request("/api/public/sites/" + siteId + "/assets/" + assetId),
      { params: Promise.resolve({ siteId, assetId }) },
    );
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("returns conflict when a historical publication retains an image", async () => {
    const { historyQuery } = deleteClient({ historical: [{ publication_version: 1 }] });
    const response = await mediaDelete(request("/api/sites/" + siteId + "/assets/" + assetId, "DELETE"), context);
    expect(response.status).toBe(409);
    expect(historyQuery.contains).toHaveBeenCalledWith("asset_ids", [assetId]);
    expect(deleteAssetMock).not.toHaveBeenCalled();
  });

  it("returns conflict when the saved draft still references an image", async () => {
    deleteClient({ draft: { heroAssetId: assetId } });
    const response = await mediaDelete(request("/api/sites/" + siteId + "/assets/" + assetId, "DELETE"), context);
    expect(response.status).toBe(409);
    expect(deleteAssetMock).not.toHaveBeenCalled();
  });

  it("returns conflict when the guarded Storage deletion loses a publication race", async () => {
    deleteClient();
    deleteAssetMock.mockRejectedValue(new Error("asset-in-use"));
    const response = await mediaDelete(request("/api/sites/" + siteId + "/assets/" + assetId, "DELETE"), context);
    expect(response.status).toBe(409);
  });
});
