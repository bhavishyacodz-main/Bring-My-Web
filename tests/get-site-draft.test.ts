import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));

import { getSiteDraftForUser } from "@/server/sites/get-site-draft";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { cloneTemplateDefaultDocument } from "@/features/templates/validate-template-document";

const template = getTemplatePackage("bio-studio")!;
const siteId = "10000000-0000-4000-8000-000000000001";

function configureClient(overrides: Record<string, unknown> = {}) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.maybeSingle.mockResolvedValue({
    data: {
      id: siteId,
      name: "Example studio",
      slug: "example-studio",
      template_id: template.manifest.id,
      template_version: template.manifest.version,
      content_schema_version: template.manifest.documentSchemaVersion,
      draft_content: cloneTemplateDefaultDocument(template),
      revision: 3,
      updated_at: "2026-12-20T00:00:00.000Z",
      ...overrides,
    },
    error: null,
  });
  createClientMock.mockResolvedValue({
    from: vi.fn().mockReturnValue(query),
  });
  return query;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getSiteDraftForUser persisted revision contract", () => {
  it("rejects malformed site IDs before creating a database client", async () => {
    await expect(getSiteDraftForUser("synthetic-user", "not-a-uuid")).resolves.toBeNull();
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns a validated owner-scoped draft with a safe revision", async () => {
    const query = configureClient();

    await expect(getSiteDraftForUser("synthetic-user", siteId)).resolves.toMatchObject({
      id: siteId,
      templateId: template.manifest.id,
      revision: 3,
    });
    expect(query.select).toHaveBeenCalledWith(
      "id, public_id, name, slug, template_id, template_version, content_schema_version, draft_content, revision, updated_at",
    );
    expect(query.eq).toHaveBeenNthCalledWith(1, "id", siteId);
    expect(query.eq).toHaveBeenNthCalledWith(2, "user_id", "synthetic-user");
  });

  it.each([
    ["unsafe bigint", Number.MAX_SAFE_INTEGER + 1],
    ["negative", -1],
    ["fractional", 1.5],
    ["non-numeric", "not-a-revision"],
  ])("fails closed for a %s stored revision", async (_label, revision) => {
    configureClient({ revision });

    await expect(getSiteDraftForUser("synthetic-user", siteId)).resolves.toBeNull();
  });

  it("adapts a supported legacy launch draft for editing without mutating storage", async () => {
    const query = configureClient({ template_version: "1.0.0", content_schema_version: 1 });

    await expect(getSiteDraftForUser("synthetic-user", siteId)).resolves.toMatchObject({
      id: siteId,
      templateId: template.manifest.id,
      revision: 3,
    });
    expect(query.select).toHaveBeenCalledWith(
      "id, public_id, name, slug, template_id, template_version, content_schema_version, draft_content, revision, updated_at",
    );
  });

  it("rejects an unsupported legacy template version", async () => {
    configureClient({ template_version: "0.9.0", content_schema_version: 1 });

    await expect(getSiteDraftForUser("synthetic-user", siteId)).resolves.toBeNull();
  });
});
