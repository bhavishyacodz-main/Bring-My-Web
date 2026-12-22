import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, sameOriginMock, readinessMock, listMock, publishMock, rollbackMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  sameOriginMock: vi.fn(),
  readinessMock: vi.fn(),
  listMock: vi.fn(),
  publishMock: vi.fn(),
  rollbackMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/security/request-origin", () => ({ isSameOriginRequest: sameOriginMock }));
vi.mock("@/server/sites/publication-readiness", () => ({ getSitePublicationReadiness: readinessMock }));
vi.mock("@/server/sites/publications", () => ({
  listSitePublications: listMock,
  publishSiteSnapshot: publishMock,
  rollbackSitePublication: rollbackMock,
}));

import { GET as readinessGET } from "@/app/api/sites/[siteId]/publication-readiness/route";
import { GET as historyGET, POST as publishPOST } from "@/app/api/sites/[siteId]/publications/route";
import { POST as rollbackPOST } from "@/app/api/sites/[siteId]/publications/[version]/rollback/route";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const context = { params: Promise.resolve({ siteId }) };
const publication = {
  site_id: siteId,
  publication_version: 3,
  source_draft_revision: 9,
  snapshot_checksum: "a".repeat(32),
  created_at: "2026-12-21T00:00:00.000Z",
};

function request(path: string, body?: unknown) {
  return new Request("https://example.test" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sameOriginMock.mockReturnValue(true);
  createClientMock.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) },
  });
});

describe("publication API route contracts", () => {
  it("returns a safe blocked-readiness response when the publication migration is unavailable", async () => {
    readinessMock.mockResolvedValue({
      siteId, name: "Example", slug: "example", status: "draft",
      canPublish: false, publicationEnabled: false, currentPublicationVersion: null,
      checks: { savedDraftValid: true, mediaReferencesValid: true, publicationSchemaAvailable: false },
      blockers: ["Publishing remains disabled until the immutable publication schema is deployed."],
    });
    const response = await readinessGET(request("/api/sites/" + siteId), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({ canPublish: false, publicationEnabled: false });
  });

  it("returns not-found when readiness cannot access the site", async () => {
    readinessMock.mockResolvedValue(null);
    const response = await readinessGET(request("/api/sites/" + siteId), context);
    expect(response.status).toBe(404);
  });

  it("rejects unauthenticated publication history requests", async () => {
    createClientMock.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    const response = await historyGET(request("/api/sites/" + siteId + "/publications"), context);
    expect(response.status).toBe(401);
    expect(listMock).not.toHaveBeenCalled();
  });

  it("rejects malformed and out-of-range history limits with HTTP 400", async () => {
    for (const limit of ["abc", "0", "101", "1.5"]) {
      const response = await historyGET(request("/api/sites/" + siteId + "/publications?limit=" + limit), context);
      expect(response.status).toBe(400);
    }
    expect(listMock).not.toHaveBeenCalled();
  });

  it("returns owner-scoped publication history metadata", async () => {
    listMock.mockResolvedValue([publication]);
    const response = await historyGET(request("/api/sites/" + siteId + "/publications?limit=25"), context);
    expect(response.status).toBe(200);
    expect(listMock).toHaveBeenCalledWith(userId, siteId, 25);
    await expect(response.json()).resolves.toMatchObject({ publications: [publication] });
  });

  it("rejects malformed and out-of-range publication history cursors", async () => {
    for (const cursor of ["abc", "0", "-1", "1.5", "9007199254740992"]) {
      const response = await historyGET(
        request("/api/sites/" + siteId + "/publications?beforeVersion=" + cursor),
        context,
      );
      expect(response.status).toBe(400);
    }
    expect(listMock).not.toHaveBeenCalled();
  });

  it("returns a continuation cursor for a full publication history page", async () => {
    listMock.mockResolvedValue([
      publication,
      { ...publication, publication_version: 2 },
    ]);
    const response = await historyGET(
      request("/api/sites/" + siteId + "/publications?limit=2&beforeVersion=4"),
      context,
    );
    expect(response.status).toBe(200);
    expect(listMock).toHaveBeenCalledWith(userId, siteId, 2, 4);
    await expect(response.json()).resolves.toMatchObject({
      publications: [publication, { publication_version: 2 }],
      nextBeforeVersion: 2,
    });
  });

  it("rejects oversized publication requests before creating a snapshot", async () => {
    const response = await publishPOST(
      request("/api/sites/" + siteId + "/publications", {
        expectedDraftRevision: 9,
        expectedPublicationVersion: 2,
        extra: "x".repeat(5000),
      }),
      context,
    );
    expect(response.status).toBe(413);
    expect(publishMock).not.toHaveBeenCalled();
  });

  it("maps stale draft conflicts to HTTP 409 without creating a public URL", async () => {
    publishMock.mockResolvedValue({ ok: false, reason: "conflict", message: "The draft changed." });
    const response = await publishPOST(
      request("/api/sites/" + siteId + "/publications", { expectedDraftRevision: 8, expectedPublicationVersion: 2 }),
      context,
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ reason: "conflict" });
    expect(publishMock).toHaveBeenCalledWith({
      userId, siteId, expectedDraftRevision: 8, expectedPublicationVersion: 2,
    });
  });

  it("returns the public path only after a confirmed publication succeeds", async () => {
    publishMock.mockResolvedValue({ ok: true, publication });
    const response = await publishPOST(
      request("/api/sites/" + siteId + "/publications", { expectedDraftRevision: 9, expectedPublicationVersion: 2 }),
      context,
    );
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ ok: true, publicUrl: "/s/" + siteId });
  });

  it("accepts a valid numeric content-length header on rollback requests", async () => {
    rollbackMock.mockResolvedValue({ ok: true, publication: { ...publication, publication_version: 4 } });
    const response = await rollbackPOST(
      new Request("https://example.test/api/sites/" + siteId + "/publications/1/rollback", {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": "48" },
        body: JSON.stringify({ expectedPublicationVersion: 3 }),
      }),
      { params: Promise.resolve({ siteId, version: "1" }) },
    );
    expect(response.status).toBe(201);
  });

  it("rejects oversized rollback payloads before creating a publication", async () => {
    const response = await rollbackPOST(
      request("/api/sites/" + siteId + "/publications/1/rollback", {
        expectedPublicationVersion: 3,
        extra: "x".repeat(5000),
      }),
      { params: Promise.resolve({ siteId, version: "1" }) },
    );
    expect(response.status).toBe(413);
    expect(rollbackMock).not.toHaveBeenCalled();
  });

  it("rejects JSON-like but invalid content types for rollback requests", async () => {
    const response = await rollbackPOST(
      new Request("https://example.test/api/sites/" + siteId + "/publications/1/rollback", {
        method: "POST",
        headers: { "content-type": "application/jsonp" },
        body: JSON.stringify({ expectedPublicationVersion: 3 }),
      }),
      { params: Promise.resolve({ siteId, version: "1" }) },
    );
    expect(response.status).toBe(415);
    expect(rollbackMock).not.toHaveBeenCalled();
  });

  it("rejects application/jsonp for publication requests", async () => {
    const response = await publishPOST(
      new Request("https://example.test/api/sites/" + siteId + "/publications", {
        method: "POST",
        headers: { "content-type": "application/jsonp" },
        body: JSON.stringify({ expectedDraftRevision: 9, expectedPublicationVersion: 2 }),
      }),
      context,
    );
    expect(response.status).toBe(415);
    expect(publishMock).not.toHaveBeenCalled();
  });

  it("requires JSON content type for rollback requests", async () => {
    const response = await rollbackPOST(
      new Request("https://example.test/api/sites/" + siteId + "/publications/1/rollback", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ expectedPublicationVersion: 3 }),
      }),
      { params: Promise.resolve({ siteId, version: "1" }) },
    );
    expect(response.status).toBe(415);
    expect(rollbackMock).not.toHaveBeenCalled();
  });

  it("creates rollback as a new version and returns its public path", async () => {
    rollbackMock.mockResolvedValue({ ok: true, publication: { ...publication, publication_version: 4 } });
    const response = await rollbackPOST(
      request("/api/sites/" + siteId + "/publications/1/rollback", { expectedPublicationVersion: 3 }),
      { params: Promise.resolve({ siteId, version: "1" }) },
    );
    expect(response.status).toBe(201);
    expect(rollbackMock).toHaveBeenCalledWith({
      userId, siteId, targetPublicationVersion: 1, expectedPublicationVersion: 3,
    });
    await expect(response.json()).resolves.toMatchObject({
      ok: true, publicUrl: "/s/" + siteId, publication: { publication_version: 4 },
    });
  });
});
