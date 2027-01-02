import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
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
