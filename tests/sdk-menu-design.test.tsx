import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  parsePackage,
  seed,
  snapshot,
  withDishIds,
} from "@/features/designs/package";
import { MenuPage } from "@/features/designs/modules";
import {
  withMenuPhoto,
  studioMenuMedia,
  retainMenuPhotos,
} from "@/features/designs/media";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import menu from "@/features/designs/menu.json";

it("assigns legacy IDs and persists photo association across reordering", () => {
  const original = parsePackage(menu);
  const doc = seed(original);
  const spec = snapshot(doc, original.base)!;
  const [a, b] = spec.menu!.items;
  expect(a.id).toBeTruthy();
  expect(a.id).not.toBe(b.id);
  const withPhotos = withMenuPhoto(
    withMenuPhoto(doc, a.id!, "first"),
    b.id!,
    "second",
  );
  const reordered = {
    ...spec,
    menu: { ...spec.menu!, items: [b, a, ...spec.menu!.items.slice(2)] },
  };
  withPhotos.metadata.studio = JSON.parse(JSON.stringify(reordered));
  expect(snapshot(withPhotos, spec.base)?.menu?.items[0].id).toBe(b.id);
  expect(studioMenuMedia(withPhotos)[a.id!]).toBe("first");
  expect(collectSiteAssetIds(withPhotos).sort()).toEqual(["first", "second"]);
  expect(collectSiteAssetIds(retainMenuPhotos(withPhotos, [b.id!]))).toEqual([
    "second",
  ]);
  expect(JSON.stringify(reordered)).not.toContain("assetId");
  expect(withDishIds(spec.menu!)).toEqual(spec.menu);
});
it("renders styled native photo cards, badges and category filters", () => {
  const spec = parsePackage({
    ...menu,
    menu: {
      ...menu.menu,
      items: menu.menu.items.map((d, i) => ({
        ...d,
        id: "dish-" + (i + 1),
        badge: i ? "" : "Fresh",
      })),
      design: {
        layout: "grid",
        accent: "#221144",
        surface: "#f0e1d2",
        radius: 20,
        initialOpen: true,
        categoryFilter: true,
      },
    },
  });
  const html = renderToStaticMarkup(
    <MenuPage
      p={{ heading: "Bakery", contact: "919876543210", details: "Our menu" }}
      m={spec.menu!}
      theme="amber"
      live={false}
      photos={{ "dish-1": "/asset/one" }}
    />,
  );
  expect(html).toContain("bm-menu-grid");
  expect(html).toContain("/asset/one");
  expect(html).toContain("Fresh");
  expect(html).toContain("--dish-radius:20px");
  expect(html).toContain('aria-label="Menu categories"');
});
it("rejects duplicate IDs, remote photos and unsafe styles", () => {
  for (const design of [
    { layout: "script" },
    { layout: "grid", accent: "url(https://example.com)" },
    { layout: "list", radius: 99 },
    { layout: "compact", initialOpen: "yes" },
  ])
    expect(() =>
      parsePackage({ ...menu, menu: { ...menu.menu, design } }),
    ).toThrow();
  const item = menu.menu.items[0];
  for (const items of [
    [
      { ...item, id: "x" },
      { ...item, id: "x" },
    ],
    [{ ...item, photo: "https://example.com" }],
    [{ ...item, assetId: "other-site" }],
    [{ ...item, badge: "<script>" }],
  ])
    expect(() =>
      parsePackage({ ...menu, menu: { ...menu.menu, items } }),
    ).toThrow();
});
