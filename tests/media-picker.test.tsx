import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import MediaPicker from "@/features/templates/media-picker";

describe("site media picker", () => {
  it("renders a labelled image selector and editable alt text", () => {
    const html = renderToStaticMarkup(<MediaPicker label="Hero image" assetId="" altText="Describe the hero" onChange={vi.fn()} />);
    expect(html).toContain("Choose image");
    expect(html).toContain("Image alt text");
    expect(html).toContain("Describe the hero");
    expect(html).toContain("Connect a saved website");
    expect(html).not.toContain("Paste image asset ID");
  });

  it("shows the selected asset without exposing its private object path", () => {
    const html = renderToStaticMarkup(<MediaPicker siteId="site-a" label="Logo" assetId="asset-12345678" altText="Store logo" onChange={vi.fn()} />);
    expect(html).toContain("Selected image · asset-12");
    expect(html).toContain("Choose image");
    expect(html).not.toContain("object_path");
  });
});
