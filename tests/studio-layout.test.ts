import { it, expect } from "vitest";
import { inspectLayout, type Block } from "@/features/designs/layout";
import { parsePackage, seed, snapshot } from "@/features/designs/package";
import { samples } from "@/features/designs/examples";
import { instantPackage, designFor } from "@/features/templates/instant/model";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
const valid: Block = {
  tag: "section",
  style: { color: "var(--accent)" },
  children: [{ tag: "h1", text: "Event" }, { tag: "registration" }],
};
it("keeps editable layout independent from the saved gallery version", () => {
  const spec = parsePackage({ ...samples[2], version: 2, layout: valid });
  const doc = seed(spec);
  const edit = snapshot(doc, spec.base)!;
  inspectLayout(edit.layout!).fields[0].text = "Changed";
  expect(inspectLayout(valid).fields[0].text).toBe("Event");
  expect(snapshot(doc, spec.base)?.layout?.children?.[0].text).toBe("Changed");
  expect(
    validateTemplateDocument(doc, instantPackage(designFor(spec.base)!)).valid,
  ).toBe(true);
});
it("rejects incompatible forms or scripts even via direct JSON", () => {
  for (const layout of [
    { tag: "script", text: "x" },
    { tag: "div", text: "x", onClick: "x" },
    { tag: "p", text: "x", style: { background: "url(https://example.com)" } },
    { tag: "p", text: "x", style: { position: "fixed" } },
    { tag: "p", text: "x", style: { color: "var(--other)" } },
    { tag: "div", children: [valid, valid] },
  ]) {
    expect(() => parsePackage({ ...samples[2], version: 2, layout })).toThrow();
  }
  expect(() =>
    parsePackage({ ...samples[1], version: 2, layout: valid }),
  ).toThrow();
  expect(() =>
    parsePackage({ ...samples[2], version: 1, layout: valid }),
  ).toThrow();
});
it("limits depth and editable field count", () => {
  let tree: Block = { tag: "p", text: "OK" };
  for (let i = 0; i < 19; i++) tree = { tag: "div", children: [tree] };
  expect(() => inspectLayout(tree)).toThrow();
  expect(() =>
    inspectLayout({
      tag: "div",
      children: Array(101).fill({ tag: "p", text: "x" }),
    }),
  ).toThrow();
});

it("validates responsive styles and motion on the server", () => {
  const layout = {
    tag: "p",
    text: "Hello",
    motion: "rise",
    responsive: [{ maxWidth: 600, style: { fontSize: "20px" } }],
  };
  expect(parsePackage({ ...samples[2], version: 2, layout }).layout).toEqual(
    layout,
  );
  for (const bad of [
    { ...layout, motion: "url(evil)" },
    {
      ...layout,
      responsive: [{ maxWidth: 600, style: { color: "red;}body{color:red" } }],
    },
    { ...layout, responsive: [{ maxWidth: "600px", style: { color: "red" } }] },
    {
      ...layout,
      responsive: [
        { maxWidth: 600, style: { background: "url(https://example.org)" } },
      ],
    },
  ])
    expect(() =>
      parsePackage({ ...samples[2], version: 2, layout: bad }),
    ).toThrow();
});
