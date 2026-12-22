import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, sameOriginMock, createSiteDraftMock, saveSiteDraftMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  createSiteDraftMock: vi.fn(),
  saveSiteDraftMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/sites/create-site-draft", () => ({ createSiteDraft: createSiteDraftMock }));
vi.mock("@/server/sites/save-site-draft", () => ({ saveSiteDraft: saveSiteDraftMock }));

import { POST as createSitePOST } from "@/app/api/sites/route";
import { PUT as saveDraftPUT } from "@/app/api/sites/[siteId]/draft/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const context = { params: Promise.resolve({ siteId }) };

function makeRequest(url: string, method: string, contentType: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { "content-type": contentType },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
  });
});

describe("site write API content types", () => {
  it("rejects application/jsonp for site creation", async () => {
    const response = await createSitePOST(makeRequest(
      "https://example.test/api/sites", "POST", "application/jsonp",
      { templateId: "bio_studio", name: "Example", requestKey: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
    ));
    expect(response.status).toBe(415);
    expect(createSiteDraftMock).not.toHaveBeenCalled();
  });

  it("accepts application/json with a charset parameter for site creation", async () => {
    createSiteDraftMock.mockResolvedValue({ ok: true, site: { id: siteId } });
    const response = await createSitePOST(makeRequest(
      "https://example.test/api/sites", "POST", "application/json; charset=utf-8",
      { templateId: "bio_studio", name: "Example", requestKey: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
    ));
    expect(response.status).toBe(201);
    expect(createSiteDraftMock).toHaveBeenCalledOnce();
  });

  it("rejects application/jsonp for draft saves before invoking persistence", async () => {
    const response = await saveDraftPUT(makeRequest(
      "https://example.test/api/sites/" + siteId + "/draft", "PUT", "application/jsonp",
      { expectedRevision: 0, document: {} },
    ), context);
    expect(response.status).toBe(415);
    expect(saveSiteDraftMock).not.toHaveBeenCalled();
  });

  it("returns a safe retry response when draft persistence throws", async () => {
    saveSiteDraftMock.mockRejectedValue(new Error("private database detail"));
    const response = await saveDraftPUT(makeRequest(
      "https://example.test/api/sites/" + siteId + "/draft", "PUT", "application/json",
      { expectedRevision: 0, document: {} },
    ), context);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      code: "DRAFT_SAVE_UNCONFIRMED",
      error: "The draft could not be saved or confirmed. Reopen this website to check the latest server-saved revision before retrying. Contact support with this reference if the issue continues.",
      supportReference: expect.any(String),
    });
  });

  it("accepts application/json for draft saves", async () => {
    saveSiteDraftMock.mockResolvedValue({ ok: true, revision: 1 });
    const response = await saveDraftPUT(makeRequest(
      "https://example.test/api/sites/" + siteId + "/draft", "PUT", "application/json",
      { expectedRevision: 0, document: {} },
    ), context);
    expect(response.status).toBe(200);
    expect(saveSiteDraftMock).toHaveBeenCalledWith({
      userId, siteId, expectedRevision: 0, document: {},
    });
  });
});
