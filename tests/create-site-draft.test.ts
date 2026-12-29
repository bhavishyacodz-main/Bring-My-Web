import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, getTemplatePackageMock, validateTemplateDocumentMock, makeSiteSlugMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  getTemplatePackageMock: vi.fn(),
  validateTemplateDocumentMock: vi.fn(),
  makeSiteSlugMock: vi.fn(),
}));

const saveMock = vi.hoisted(()=>vi.fn());
vi.mock("@/server/sites/save-site-draft",()=>({saveSiteDraft:saveMock}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/features/templates/template-registry", () => ({ getTemplatePackage: getTemplatePackageMock }));
vi.mock("@/features/templates/validate-template-document", () => ({ validateTemplateDocument: validateTemplateDocumentMock }));
vi.mock("@/server/sites/site-slug", () => ({ makeSiteSlug: makeSiteSlugMock }));

import { createSiteDraft } from "@/server/sites/create-site-draft";

const siteId = "10000000-0000-4000-8000-000000000001";
const ownerId = "30000000-0000-4000-8000-000000000003";
const requestKey = "20000000-0000-4000-8000-000000000002";
const slug = "example-studio-12345678123442348234123456789abc";
const template = {
  manifest: {
    id: "tpl_skillbridge_education_v1",
    version: "1.1.1",
    documentSchemaVersion: 2,
    publicationStatus: "published",
  },
  defaultDocument: {sections: [],metadata:{}},
};

function configureClient(overrides: Record<string, unknown> = {}) {
  const rpc = vi.fn().mockResolvedValue({
    data: [{
      id: siteId,
      name: "Example studio",
      slug,
      template_id: template.manifest.id,
      template_version: template.manifest.version,
      content_schema_version: template.manifest.documentSchemaVersion,
      ...overrides,
    }],
    error: null,
  });
  createClientMock.mockResolvedValue({ rpc });
  return rpc;
}

beforeEach(() => {
  vi.clearAllMocks();
  getTemplatePackageMock.mockReturnValue(template);
  validateTemplateDocumentMock.mockReturnValue({ valid: true, issues: [] });
  makeSiteSlugMock.mockReturnValue(slug);
});

describe("createSiteDraft persistence response contract", () => {
  it("initialises only the newly created revision and leaves edited retries intact",async()=>{
    const input={ownerId,templateId:template.manifest.id,name:"Example studio",requestKey};
    configureClient({revision:0});
    saveMock.mockResolvedValue({ok:true,revision:1});
    await expect(createSiteDraft(input)).resolves.toMatchObject({ok:true});
    expect(saveMock).toHaveBeenCalledWith(expect.objectContaining({
      userId:ownerId,siteId,expectedRevision:0,
      document:expect.objectContaining({metadata:expect.objectContaining({classLink:expect.objectContaining({name:input.name})})}),
    }));
    configureClient({revision:3});
    await expect(createSiteDraft(input)).resolves.toMatchObject({ok:true});
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it("confirms the exact requested identity and versioned template metadata", async () => {
    const rpc = configureClient();

    await expect(createSiteDraft({
      ownerId,
      templateId: template.manifest.id, name: "  Example studio  ", requestKey })).resolves.toEqual({
      ok: true,
      siteId,
      name: "Example studio",
      slug,
    });
    expect(makeSiteSlugMock).toHaveBeenCalledWith("classlink-Example studio", requestKey);
    expect(rpc).toHaveBeenCalledWith("create_site_draft_idempotent", {
      p_name: "Example studio",
      p_slug: slug,
      p_template_id: template.manifest.id,
      p_expected_template_version: template.manifest.version,
      p_expected_content_schema_version: 2,
      p_request_key: requestKey,
    });
  });

  it.each([
    ["malformed site ID", { id: "not-a-uuid" }],
    ["different site name", { name: "Another site" }],
    ["different generated slug", { slug: "another-site" }],
    ["different template ID", { template_id: "tpl_other" }],
    ["different package version", { template_version: "2.0.0" }],
    ["different document schema version", { content_schema_version: 1 }],
  ])("rejects a persistence response with %s", async (_label, overrides) => {
    configureClient(overrides);

    await expect(createSiteDraft({
      ownerId,
      templateId: template.manifest.id,
      name: "Example studio",
      requestKey,
    })).rejects.toThrow("requested identity and registered template version");
  });

  it.each([

    ["tpl_skillbridge_education_v1", "skillbridge-education"],
  ])("allows published launch package %s to reach the authoritative creation RPC", async (templateId, slugName) => {
    const publishedTemplate = { ...template, manifest: { ...template.manifest, id: templateId, slug: slugName, publicationStatus: "published" } };
    getTemplatePackageMock.mockReturnValue(publishedTemplate);
    const rpc = configureClient({ template_id: templateId });
    await expect(createSiteDraft({
      ownerId,
      templateId, name: "Example studio", requestKey })).resolves.toMatchObject({ ok: true, siteId, name: "Example studio", slug });
    expect(rpc).toHaveBeenCalledWith("create_site_draft_idempotent", {
      p_name: "Example studio", p_slug: slug, p_template_id: templateId,
      p_expected_template_version: publishedTemplate.manifest.version, p_expected_content_schema_version: 2, p_request_key: requestKey,
    });
  });

  it.each(["tpl_biostudio_v1","tpl_gym_membership_manager_v1","tpl_rentanything_auto_v1"])("blocks retired %s before creation", async templateId => {
    getTemplatePackageMock.mockReturnValue({...template, manifest:{...template.manifest,id:templateId}});
    const rpc = configureClient();
    await expect(createSiteDraft({ownerId, templateId, name:"Example",requestKey})).resolves.toMatchObject({ok:false,reason:"unavailable"});
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns the existing website when the account already owns this template", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "SITE_TEMPLATE_ALREADY_EXISTS" },
    });
    const existing = { id: siteId, name: "Existing studio", slug: "classlink-existing-studio", template_id: template.manifest.id };
    const limit = vi.fn().mockResolvedValue({ data: [existing], error: null });
    const order2 = vi.fn().mockReturnValue({ limit });
    const order1 = vi.fn().mockReturnValue({ order: order2 });
    const like = vi.fn().mockReturnThis();
    const eqTemplate = vi.fn().mockReturnValue({ like, order: order1 });
    const eqOwner = vi.fn().mockReturnValue({ eq: eqTemplate });
    const select = vi.fn().mockReturnValue({ eq: eqOwner });
    createClientMock.mockResolvedValue({ rpc, from: vi.fn().mockReturnValue({ select }) });

    await expect(createSiteDraft({
      ownerId,
      templateId: template.manifest.id,
      name: "Another studio",
      requestKey,
    })).resolves.toEqual({
      ok: true, siteId, name: "Existing studio", slug: "classlink-existing-studio", existing: true,
    });
    expect(eqOwner).toHaveBeenCalledWith("user_id", ownerId);
    expect(eqTemplate).toHaveBeenCalledWith("template_id", template.manifest.id);
    expect(like).toHaveBeenCalledWith("slug", "classlink-%");
  });

  it("refuses to guess when legacy duplicate websites exist for one template", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "SITE_TEMPLATE_ALREADY_EXISTS" },
    });
    const existing = [
      { id: siteId, name: "Older studio", slug: "classlink-older-studio", template_id: template.manifest.id },
      { id: "10000000-0000-4000-8000-000000000002", name: "Newer studio", slug: "classlink-newer-studio", template_id: template.manifest.id },
    ];
    const limit = vi.fn().mockResolvedValue({ data: existing, error: null });
    const order2 = vi.fn().mockReturnValue({ limit });
    const order1 = vi.fn().mockReturnValue({ order: order2 });
    const like = vi.fn().mockReturnThis();
    const eqTemplate = vi.fn().mockReturnValue({ like, order: order1 });
    const eqOwner = vi.fn().mockReturnValue({ eq: eqTemplate });
    const select = vi.fn().mockReturnValue({ eq: eqOwner });
    createClientMock.mockResolvedValue({ rpc, from: vi.fn().mockReturnValue({ select }) });

    await expect(createSiteDraft({
      ownerId,
      templateId: template.manifest.id, name: "Another studio", requestKey,
    })).rejects.toThrow("ambiguous");
    expect(limit).toHaveBeenCalledWith(2);
  });

  it("reports a code-published template missing from the database registry as unavailable, not as an uncertain write", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "42501",
        message: "Template is not approved for customer creation",
      },
    });
    createClientMock.mockResolvedValue({ rpc });

    await expect(createSiteDraft({
      ownerId,
      templateId: template.manifest.id,
      name: "Example studio",
      requestKey,
    })).resolves.toEqual({
      ok: false,
      reason: "unavailable",
      message: "This template is temporarily unavailable. Please try again later.",
    });
  });

  it("reports a stale deployed template version without asking customers to refresh repeatedly", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: {
      code: "22023", message: "Published template version does not match the application package",
    } });
    createClientMock.mockResolvedValue({ rpc });
    await expect(createSiteDraft({
      ownerId,
      templateId: template.manifest.id, name: "Example studio", requestKey })).resolves.toEqual({
      ok: false, reason: "unavailable", message: "This template is temporarily unavailable while its setup is being updated. Please try again later. No website was created.",
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("rejects an invalid idempotency key before persistence", async () => {
    const rpc = configureClient();
    await expect(createSiteDraft({
      ownerId,
      templateId: template.manifest.id,
      name: "Example studio",
      requestKey: "not-a-uuid",
    })).resolves.toMatchObject({ ok: false, reason: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns a definitive no-write result when the registered starter document is invalid", async () => {
    validateTemplateDocumentMock.mockReturnValue({ valid: false, issues: [{ message: "Invalid starter" }] });
    await expect(createSiteDraft({
      ownerId, templateId: template.manifest.id, name: "Example studio", requestKey,
    })).resolves.toEqual({
      ok: false,
      reason: "unavailable",
      message: "This template is temporarily unavailable while its starter content is being checked. No website was created.",
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("does not call persistence when the template is unpublished", async () => {
    getTemplatePackageMock.mockReturnValue({
      ...template,
      manifest: { ...template.manifest, publicationStatus: "unpublished" },
    });
    const createClient = createClientMock;

    await expect(createSiteDraft({
      ownerId,
      templateId: template.manifest.id,
      name: "Example studio",
      requestKey,
    })).resolves.toMatchObject({ ok: false, reason: "unavailable" });
    expect(createClient).not.toHaveBeenCalled();
  });
});
