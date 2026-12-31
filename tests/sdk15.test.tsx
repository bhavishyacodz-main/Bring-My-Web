import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomPage } from "@/features/designs/custom";
import { validatedStudioPackage } from "@/features/designs/validate-draft";
import {
  defaultImageCount,
  parsePackage,
  seed,
  snapshot,
} from "@/features/designs/package";
import { inspectLayout } from "@/features/designs/layout";
import { sdkExample } from "@/features/designs/sdk-prompt";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import { designFor, instantPackage } from "@/features/templates/instant/model";
import menu from "@/features/designs/menu.json";

const remote = "https://images.example.com/cake.jpg";
const custom = {
  ...sdkExample,
  layout: {
    tag: "div",
    children: [
      { tag: "h1", text: "Fresh cake" },
      { tag: "a", text: "See menu", href: "#food" },
      { tag: "photo", slot: "cake", label: "Cake", defaultImageUrl: remote },
      {
        tag: "section",
        anchor: "food",
        children: [{ tag: "p", text: "Menu" }],
      },
    ],
  },
};

it("normalizes legacy fragments before draft creation and keeps them valid through roundtrip", () => {
  const spec = validatedStudioPackage(custom);
  const doc = seed(spec);
  expect(inspectLayout(spec.layout!).links[0].href).toBe("#sec_food");
  expect(
    validateTemplateDocument(doc, instantPackage(designFor(spec.base)!)).valid,
  ).toBe(true);
  expect(snapshot(doc, spec.base)).toEqual(spec);
  const html = renderToStaticMarkup(<CustomPage spec={spec} form={null} />);
  const target = html.match(/href="#([^"]+)"/)?.[1];
  expect(target).toBeTruthy();
  expect(html).toContain('id="' + target + '"');
});
it("renders approved defaults without a storage asset and prefers customer uploads", () => {
  const spec = validatedStudioPackage(custom);
  expect(defaultImageCount(spec)).toBe(1);
  const original = renderToStaticMarkup(
    <CustomPage spec={spec} live form={null} />,
  );
  expect(original).toContain('src="' + remote + '"');
  expect(original).toContain('referrerPolicy="no-referrer"');
  const edited = renderToStaticMarkup(
    <CustomPage
      spec={spec}
      live
      form={null}
      photos={{ cake: "/assets/customer.png" }}
    />,
  );
  expect(edited).toContain("/assets/customer.png");
  expect(edited).not.toContain(remote);
});
it("accepts default dish images and rejects unsafe image and link URLs", () => {
  const items = menu.menu.items.map((item, i) =>
    i === 0 ? { ...item, defaultImageUrl: remote } : item,
  );
  expect(
    defaultImageCount(
      validatedStudioPackage({ ...menu, menu: { ...menu.menu, items } }),
    ),
  ).toBe(1);
  for (const bad of [
    "javascript:alert(1)",
    "https://user:secret@example.com/a.png",
    "data:image/png;base64,A",
    "http://example.com/image.png",
    "https://127.0.0.1/file",
  ]) {
    expect(() =>
      parsePackage({
        ...custom,
        layout: {
          tag: "div",
          children: [{ tag: "photo", slot: "cake", defaultImageUrl: bad }],
        },
      }),
    ).toThrow();
  }
  expect(() =>
    parsePackage({
      ...custom,
      layout: { tag: "a", text: "Unsafe", href: "https://localhost/foo" },
    }),
  ).toThrow();
});
