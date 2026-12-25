import { describe, expect, it } from "vitest";
import { listTemplatePackages } from "@/features/templates/template-registry";
import { validateOriginalEditorDraft } from "@/features/templates/original-editor-validation";
import { validateSiteDocument } from "@/site-studio/schema/validate-site-document.js";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import { mapSiteAssetReferences } from "@/features/templates/original-editor-asset-refs";

describe.each(listTemplatePackages())("shared save preflight: $manifest.slug", (template) => {
  const manifest = { ...template.schema, name: template.manifest.name };
  const starter = () => structuredClone(template.defaultDocument);
  it("allows a fresh starter", () => {
    expect(validateOriginalEditorDraft(starter(), manifest, template)).toEqual([]);
  });
  it("catches a title that previously passed the editor but failed the API", () => {
    const document = starter();
    document.site.title = "x".repeat(121);
    expect(validateSiteDocument(document, manifest)).toEqual([]);
    expect(validateTemplateDocument(document, template).valid).toBe(false);
    expect(validateOriginalEditorDraft(document, manifest, template)).toContainEqual(
      expect.objectContaining({ path: "$.site.title" }),
    );
  });
  it("catches unsafe customer links in metadata", () => {
    const document = starter();
    document.metadata.website = "javascript:alert(1)";
    expect(validateSiteDocument(document, manifest)).toEqual([]);
    expect(validateTemplateDocument(document, template).valid).toBe(false);
    expect(validateOriginalEditorDraft(document, manifest, template)).toContainEqual(
      expect.objectContaining({ path: "$.metadata.website" }),
    );
  });
  it("rejects an oversized draft before sending it to the API", () => {
    const document = starter();
    document.metadata.extra = "x".repeat(1_000_000);
    expect(validateOriginalEditorDraft(document, manifest, template)).toContainEqual(
      expect.objectContaining({ message: expect.stringContaining("1 MB") }),
    );
  });
  it("accepts valid editor asset references and rejects invalid references", () => {
    const document = starter();
    const assetId = "12345678-1234-4123-8123-123456789abc";
    document.metadata.assetId = "ast_" + assetId;
    expect(mapSiteAssetReferences(document, "storage").metadata.assetId).toBe(assetId);
    expect(validateOriginalEditorDraft(document, manifest, template)).toEqual([]);
    document.metadata.assetId = "ast_invalid";
    expect(validateOriginalEditorDraft(document, manifest, template)).toContainEqual(
      expect.objectContaining({ message: expect.stringContaining("image reference") }),
    );
  });
});

it.each(listTemplatePackages().filter((template) =>
  template.defaultDocument.sections.some((section) => typeof section.props.website === "string"),
))("catches an unsafe contact website edited by a customer: $manifest.slug", (template) => {
  const document = structuredClone(template.defaultDocument);
  const manifest = { ...template.schema, name: template.manifest.name };
  const index = document.sections.findIndex((section) => typeof section.props.website === "string");
  document.sections[index].props.website = "javascript:alert(1)";
  expect(validateSiteDocument(document, manifest)).toEqual([]);
  expect(validateOriginalEditorDraft(document, manifest, template)).toContainEqual(
    expect.objectContaining({ path: "$.sections[" + index + "].props.website" }),
  );
  document.sections[index].props.website = "https://example.test";
  expect(validateOriginalEditorDraft(document, manifest, template)).toEqual([]);
});
