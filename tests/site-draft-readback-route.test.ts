import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, getSiteDraftMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  getSiteDraftMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/server/sites/get-site-draft", () => ({ getSiteDraftForUser: getSiteDraftMock }));

import { GET } from "@/app/api/sites/[siteId]/draft/route";

const siteId = "10000000-0000-4000-8000-000000000001";
const draft = {
  id: siteId,
  revision: 7,
  updatedAt: "2026-12-25T10:00:00.000Z",
  document: { sections: [{ id: "hero", type: "hero", props: { headline: "Saved heading" } }] },
};

function request() {
  return new Request("https://bringmyweb.test/api/sites/" + siteId + "/draft");
}

beforeEach(() => {
  vi.clearAllMocks();
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "owner-1" } }, error: null }) },
  });
});

describe("private draft readback endpoint", () => {
  it("returns only the authenticated owner's saved revision and document", async () => {
    getSiteDraftMock.mockResolvedValue(draft);
    const response = await GET(request(), { params: Promise.resolve({ siteId }) });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({
      revision: draft.revision,
      updatedAt: draft.updatedAt,
      document: draft.document,
    });
    expect(getSiteDraftMock).toHaveBeenCalledWith("owner-1", siteId);
  });

  it("returns a non-enumerating not-found response for unavailable or non-owned sites", async () => {
    getSiteDraftMock.mockResolvedValue(null);
    const response = await GET(request(), { params: Promise.resolve({ siteId }) });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "SITE_DRAFT_NOT_FOUND" });
  });

  it("fails closed when the authenticated draft cannot be read", async () => {
    getSiteDraftMock.mockRejectedValue(new Error("database unavailable"));
    const response = await GET(request(), { params: Promise.resolve({ siteId }) });

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({ code: "DRAFT_READ_UNCONFIRMED" });
  });

  it("does not query a draft when authentication is missing", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    const response = await GET(request(), { params: Promise.resolve({ siteId }) });

    expect(response.status).toBe(401);
    expect(getSiteDraftMock).not.toHaveBeenCalled();
  });
});
