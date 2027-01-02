import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { deckPage } from "@/features/designs/cinematic-deck";
import { CustomPage } from "@/features/designs/custom";
import { peaceStory } from "@/features/designs/peace-story";
import { validatedStudioPackage } from "@/features/designs/validate-draft";
import { inspectLayout } from "@/features/designs/layout";

it("validates the interactive starter and renders the editable cover", () => {
  const spec = validatedStudioPackage(JSON.parse(JSON.stringify(peaceStory)));
  expect(inspectLayout(spec.layout!).fields.length).toBe(27);
  const html = renderToStaticMarkup(<CustomPage spec={spec} form={null} />);
  expect(html).toContain("Frost-o-Meter");
  expect(html).toContain("My Favorite Person");
});
it("rejects scripts, malformed stages, duplicate stages and nested decks", () => {
  const source = peaceStory.layout;
  const cover = source.children[0];
  for (const children of [
    [],
    [cover, cover],
    [{ ...cover, label: "script" }],
    [{ ...cover, children: [] }],
    [
      {
        ...cover,
        children: [...cover.children.slice(1), { tag: "script", text: "bad" }],
      },
    ],
  ]) {
    expect(() =>
      validatedStudioPackage({
        ...peaceStory,
        layout: { tag: "story", children },
      }),
    ).toThrow();
  }
  expect(() => inspectLayout({ tag: "div", children: [source] })).toThrow();
});

it("renders a reusable cinematic deck with normal editable content", () => {
  const spec = validatedStudioPackage({
    ...peaceStory,
    slug: "cinematic-demo",
    layout: {
      tag: "deck",
      children: [
        {
          tag: "section",
          children: [
            { tag: "h1", text: "Welcome", label: "Heading", group: "Cover" },
          ],
        },
        {
          tag: "section",
          children: [
            {
              tag: "p",
              text: "Next chapter",
              label: "Message",
              group: "Chapter",
            },
          ],
        },
      ],
    },
  });
  expect(inspectLayout(spec.layout!).fields.length).toBe(2);
  const html = renderToStaticMarkup(<CustomPage spec={spec} form={null} />);
  expect(html).toContain("bm-cinema-panel");
  expect(html).toContain("Next chapter");
  expect(() =>
    inspectLayout({ tag: "div", children: [spec.layout!] }),
  ).toThrow();
  expect(() =>
    inspectLayout({ tag: "deck", children: [{ tag: "p", text: "invalid" }] }),
  ).toThrow();
});

it("keeps the long chapter active until the next chapter crosses the viewport center", () => {
  const panels = [
    { top: 0, height: 1600 },
    { top: 1600, height: 500 },
  ];
  expect(deckPage(800, 500, panels)).toBe(0);
  expect(deckPage(1349, 500, panels)).toBe(0);
  expect(deckPage(1351, 500, panels)).toBe(1);
});
