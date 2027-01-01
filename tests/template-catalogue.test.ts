import { expect, test } from "vitest";
import { starters } from "../src/features/designs/starters";
import { samples } from "../src/features/designs/examples";
import { sdkExample } from "../src/features/designs/sdk-prompt";
import { validatedStudioPackage } from "../src/features/designs/validate-draft";
import { seed, snapshot } from "../src/features/designs/package";
import { designFor } from "../src/features/templates/instant/model";

for (const template of [...starters, ...samples, sdkExample]) {
  test("import, seed and restore " + template.name, () => {
    const spec = validatedStudioPackage(template);
    const doc = seed(spec);
    const base = designFor(spec.base)!;
    expect(base).toBeDefined();
    const restored = snapshot(doc, base.slug);
    expect(restored?.slug).toBe(spec.slug);
    expect(() => validatedStudioPackage(restored)).not.toThrow();
  });
}

test("section links remain connected after package normalization and draft reopen", () => {
  const spec = validatedStudioPackage({
    ...sdkExample,
    layout: { tag: "div", children: [
      { tag: "h1", text: "Menu" },
      { tag: "a", text: "Browse", href: "#import-section-1" },
      { tag: "section", anchor: "import-section-1", children: [
        { tag: "p", text: "Items available today" }
      ] }
    ] }
  });
  expect(spec.layout?.children?.[1].href).toBe("#sec_import-section-1");
  expect(snapshot(seed(spec),spec.base)?.layout?.children?.[2].anchor).toBe("import-section-1");
  expect(() => validatedStudioPackage({
    ...spec,
    layout: { ...spec.layout, children: spec.layout?.children?.slice(0, 2) }
  })).toThrow(/Link target/);
});
