import { describe, expect, it } from "vitest";
import { buildSamplePreview, sampleImageFallback } from "../src/features/templates/sample-preview.js";

describe("sample preview image fallbacks", () => {
  it("uses a distinct local illustration for the bracelet sample", () => {
    expect(sampleImageFallback("__bmw_sample_shop-bracelet")).toBe("/sample-content/shop-bracelet.svg");
    expect(sampleImageFallback("__bmw_sample_shop-bracelet")).not.toBe(
      sampleImageFallback("__bmw_sample_shop-product"),
    );
  });

  it("does not resolve arbitrary or customer-owned asset identifiers as sample art", () => {
    expect(sampleImageFallback("customer-upload-123")).toBeUndefined();
    expect(sampleImageFallback("__bmw_sample_unknown")).toBeUndefined();
    expect(sampleImageFallback("")).toBeUndefined();
  });

  it("leaves documents and asset maps untouched when sample content is disabled", () => {
    const document = { sections: [{ id: "hero", type: "hero", enabled: true, props: { heroImageAssetId: "" } }] };
    const assetUrls = { customerAsset: "/private/customer-image.webp" };
    const result = buildSamplePreview("tpl_biostudio_v1", document, assetUrls, false);
    expect(result.document).toBe(document);
    expect(result.assetUrls).toBe(assetUrls);
  });

  it("preserves a configured customer image while filling only an empty sample slot", () => {
    const document = {
      sections: [{
        id: "products",
        type: "products",
        enabled: true,
        props: {
          items: [
            { id: "existing", assetId: "customer-upload-123" },
            { id: "empty", assetId: "" },
          ],
        },
      }],
    };
    const result = buildSamplePreview("tpl_biostudio_v1", document, {}, true);
    const items = result.document.sections[0].props.items;
    expect(items[0].assetId).toBe("customer-upload-123");
    expect(items[1].assetId).toBe("__bmw_sample_shop-product");
    expect(result.assetUrls["__bmw_sample_shop-product"]).toContain("images.pexels.com");
    expect(document.sections[0].props.items[1].assetId).toBe("");
  });
});
