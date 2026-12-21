import { describe, expect, it } from "vitest";
import { mapSiteAssetReferences, toEditorAssetReference } from "../src/features/templates/original-editor-asset-refs";
const assetId = "8c4f9c22-5c12-4c5a-8e16-9b52b3f7d120";
describe("original editor asset reference bridge", () => {
  it("converts UUID asset references to the original editor's opaque ID format", () => {
    expect(toEditorAssetReference(assetId)).toBe("ast_" + assetId);
    expect(mapSiteAssetReferences({ heroImageAssetId: assetId, items: [{ id: "item_1", assetId }], unrelatedId: assetId }, "editor"))
      .toEqual({ heroImageAssetId: "ast_" + assetId, items: [{ id: "item_1", assetId: "ast_" + assetId }], unrelatedId: assetId });
  });
  it("converts editor asset references back to UUIDs before draft persistence", () => {
    expect(mapSiteAssetReferences({ logoAssetId: "ast_" + assetId, items: [{ assetId: "ast_" + assetId }], unrelatedId: "ast_" + assetId }, "storage"))
      .toEqual({ logoAssetId: assetId, items: [{ assetId }], unrelatedId: "ast_" + assetId });
  });
  it("leaves empty and non-UUID references unchanged", () => {
    expect(mapSiteAssetReferences({ imageAssetId: "", nested: { assetId: "ast_legacyopaque" } }, "storage"))
      .toEqual({ imageAssetId: "", nested: { assetId: "ast_legacyopaque" } });
  });
});
