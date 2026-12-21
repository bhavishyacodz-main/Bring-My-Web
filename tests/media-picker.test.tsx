import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import MediaPicker, { isMediaAssetProtected } from "@/features/templates/media-picker";

describe("site media picker", () => {
  it("protects any asset still referenced by the current unsaved editor document", () => {
    expect(isMediaAssetProtected("asset-a", ["asset-a", "asset-b"])).toBe(true);
    expect(isMediaAssetProtected("asset-c", ["asset-a", "asset-b"])).toBe(false);
    expect(isMediaAssetProtected("", ["asset-a"])).toBe(false);
  });

  it("renders a labelled image selector and editable alt text", () => {
    const html = renderToStaticMarkup(<MediaPicker label="Hero image" assetId="" altText="Describe the hero" onChange={vi.fn()} />);
    expect(html).toContain("Choose image");
    expect(html).toContain("Image alt text");
    expect(html).toContain("Describe the hero");
    expect(html).toContain("Connect a saved website");
    expect(html).not.toContain("Paste image asset ID");
  });

  it("offers an accessible clear action only when an image is selected and keeps alt text editable", () => {
    const selected = renderToStaticMarkup(<MediaPicker label="Hero image" assetId="asset-12345678" altText="Mountain landscape" onChange={vi.fn()} />);
    expect(selected).toContain('aria-label="Remove selected image for Hero image"');
    expect(selected).toContain("Remove image");
    expect(selected).toContain("Mountain landscape");

    const empty = renderToStaticMarkup(<MediaPicker label="Hero image" assetId="" altText="Mountain landscape" onChange={vi.fn()} />);
    expect(empty).not.toContain("Remove selected image");
    expect(empty).toContain("Mountain landscape");
  });

  it("renders a signed thumbnail preview when the selected asset URL is available", () => {
    const html = renderToStaticMarkup(<MediaPicker siteId="site-a" label="Logo" assetId="asset-12345678" previewUrl="https://media.example/signed-image" altText="Store logo" onChange={vi.fn()} />);
    expect(html).toContain('class="bmw-media-field-thumbnail"');
    expect(html).toContain('src="https://media.example/signed-image"');
    expect(html).toContain('alt="Store logo"');
  });

  it("shows the selected asset without exposing its private object path", () => {
    const html = renderToStaticMarkup(<MediaPicker siteId="site-a" label="Logo" assetId="asset-12345678" altText="Store logo" onChange={vi.fn()} />);
    expect(html).toContain("Selected image · asset-12");
    expect(html).toContain("Choose image");
    expect(html).not.toContain("object_path");
  });
});
