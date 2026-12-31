import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { inspectLayout, type Block } from "@/features/designs/layout";
import { parsePackage, seed, snapshot } from "@/features/designs/package";
import { CustomPage } from "@/features/designs/custom";
import { studioMedia, withStudioPhoto } from "@/features/designs/media";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import menu from "@/features/designs/menu.json";

const layout: Block = {
  tag: "div",
  children: [
    {
      tag: "header",
      style: {
        position: "sticky",
        top: "0px",
        zIndex: "10",
        backdropFilter: "blur(10px)",
      },
      children: [{ tag: "a", text: "See menu", href: "#food" }],
    },
    { tag: "h1", text: "Fresh bakes" },
    { tag: "photo", slot: "cake", label: "Cake photo" },
    { tag: "photo", slot: "kitchen", label: "Kitchen photo" },
    { tag: "a", text: "Order cake", whatsappMessage: "A cake & cookies" },
    { tag: "a", text: "Call", href: "tel:+919876543210" },
    { tag: "menu", anchor: "food" },
  ],
};
it("roundtrips custom slots, links and local sticky design", () => {
  const spec = parsePackage({ ...menu, version: 2, layout });
  const doc = withStudioPhoto(
    withStudioPhoto(seed(spec), "cake", "a"),
    "kitchen",
    "b",
  );
  expect({ ...studioMedia(doc) }).toEqual({ cake: "a", kitchen: "b" });
  expect(collectSiteAssetIds(doc).sort()).toEqual(["a", "b"]);
  expect(collectSiteAssetIds(withStudioPhoto(doc, "cake", ""))).toEqual(["b"]);
  const snap = snapshot(doc, spec.base)!;
  expect(inspectLayout(snap.layout!).photos.map((p) => p.slot)).toEqual([
    "cake",
    "kitchen",
  ]);
  const html = renderToStaticMarkup(
    <CustomPage
      spec={snap}
      photos={{ cake: "/asset/a", kitchen: "/asset/b" }}
      contact="919876543210"
      live
      form={<p>Cart</p>}
    />,
  );
  expect(html).toContain("/asset/a");
  expect(html).toContain("/asset/b");
  expect(html).toContain(
    "https://wa.me/919876543210?text=A%20cake%20%26%20cookies",
  );
  expect(html).toContain("tel:+919876543210");
  const target = html.match(/href="#([^"]+)"/)?.[1];
  expect(target).toBeTruthy();
  expect(html).toContain('id="' + target + '"');
  expect(html).toContain("position:sticky");
});
it("rejects unsafe links, overlays, duplicate slots and missing anchors", () => {
  for (const block of [
    { tag: "a", text: "bad", href: "javascript:alert(1)" },
    { tag: "a", text: "bad", href: "https://user:pass@example.com" },
    { tag: "a", text: "bad", href: "//example.com" },
    { tag: "a", text: "bad", href: "#missing" },
    {
      tag: "a",
      text: "bad",
      href: "https://example.com",
      whatsappMessage: "Hi",
    },
    {
      tag: "a",
      children: [{ tag: "a", text: "nested", href: "https://example.com" }],
      href: "https://example.com",
    },
    { tag: "photo", slot: "cake" },
    { tag: "div", anchor: "food" },
    { tag: "p", text: "bad", style: { position: "fixed" } },
    { tag: "p", text: "bad", style: { zIndex: "999" } },
    { tag: "p", text: "bad", style: { backdropFilter: "blur(999px)" } },
  ] as Block[])
    expect(() =>
      inspectLayout({ ...layout, children: [...layout.children!, block] }),
    ).toThrow();
});
