import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { parsePackage, seed, snapshot } from "@/features/designs/package";
import {
  fallbackPalettes,
  choosePalette,
  paletteVariables,
} from "@/features/designs/palette";
import {
  assertPackageSize,
  MAX_PACKAGE_BYTES,
} from "@/features/designs/limits";
import { CustomPage } from "@/features/designs/custom";
import { sdkExample } from "@/features/designs/sdk-prompt";
import { inspectLayout, type Block } from "@/features/designs/layout";
const layout: Block = {
  tag: "section",
  style: { background: "var(--background)", color: "var(--text)" },
  children: [
    {
      tag: "h1",
      text: "A new gallery",
      style: { color: "var(--accent)", fontFamily: "Fraunces" },
      reveal: "rise",
    },
    {
      tag: "drawer",
      label: "Menu",
      children: [{ tag: "a", text: "Home", page: "home" }],
    },
    {
      tag: "p",
      text: "Hover here",
      hover: "lift",
      style: {
        background: "linear-gradient(var(--surface),var(--background))",
        border: "1px solid var(--border)",
      },
    },
    {
      tag: "gallery",
      label: "Gallery",
      presentation: "carousel",
      children: [
        { tag: "photo", slot: "one", label: "One" },
        { tag: "photo", slot: "two", label: "Two" },
      ],
    },
  ],
};
it("persists one palette choice across website pages and renders supported widgets", () => {
  const spec = parsePackage({
    ...sdkExample,
    layout,
    colorPalettes: fallbackPalettes,
    paletteIndex: 0,
  });
  const selected = choosePalette(spec, 4);
  const doc = seed(selected);
  const snap = snapshot(doc, selected.base)!;
  expect(snap.paletteIndex).toBe(4);
  expect(paletteVariables(snap)["--background"]).toBe(
    fallbackPalettes[4].colors.background,
  );
  const html = renderToStaticMarkup(
    <CustomPage
      spec={snap}
      live
      photos={{ one: "/assets/one", two: "/assets/two" }}
      form={null}
    />,
  );
  expect(html).toContain("bm-drawer");
  expect(html).toContain("bm-gallery-carousel");
  expect(html).toContain("bm-hover-lift");
  expect(html).toContain('data-reveal="rise"');
  expect(html).toContain(
    "--background:" + fallbackPalettes[4].colors.background,
  );
  expect(html).toContain("Enlarge One");
});
it("rejects unsafe variables, unsupported widgets and invalid palette collections", () => {
  for (const style of [
    { color: "var(--evil)" },
    { background: "linear-gradient(var(--accent),var(--evil))" },
    { color: "var(--accent,red)" },
  ] as Record<string, string>[])
    expect(() => inspectLayout({ tag: "p", text: "x", style })).toThrow();
  for (const bad of [
    { tag: "gallery", children: [{ tag: "photo", slot: "one" }] },
    { tag: "p", text: "x", presentation: "carousel" },
    { tag: "p", text: "x", hover: "script" },
    { tag: "p", text: "x", motion: "rise", reveal: "rise" },
  ])
    expect(() =>
      inspectLayout({
        tag: "div",
        children: [{ tag: "h1", text: "x" }, bad as Block],
      }),
    ).toThrow();
  expect(() =>
    parsePackage({
      ...sdkExample,
      colorPalettes: fallbackPalettes.slice(0, 3),
    }),
  ).toThrow();
  expect(() => parsePackage({ ...sdkExample, paletteIndex: 99 })).toThrow();
});
it("allows larger bounded packages and rejects excessive data", () => {
  const large = {
    ...sdkExample,
    layout: {
      tag: "div",
      children: Array.from({ length: 60 }, (_, i) => ({
        tag: "p",
        text: "a".repeat(1400),
        label: "Text " + i,
      })),
    },
  };
  expect(JSON.stringify(large).length).toBeGreaterThan(60 * 1024);
  expect(() => assertPackageSize(large)).not.toThrow();
  expect(parsePackage(large).layout).toEqual(large.layout);
  expect(() =>
    assertPackageSize({ text: "a".repeat(MAX_PACKAGE_BYTES) }),
  ).toThrow();
});
