import { it, expect } from "vitest";
import { inspectSource, suggestRepair } from "@/features/designs/import-check";
import { cleanSource, importReport } from "@/features/designs/import-report";
import { peaceStory } from "@/features/designs/peace-story";
import { sdkExample } from "@/features/designs/sdk-prompt";
import { validatedStudioPackage } from "@/features/designs/validate-draft";

const valid = JSON.stringify(peaceStory);
function check(raw: string) {
  try {
    JSON.parse(cleanSource(raw));
  } catch (error) {
    return importReport(raw, error);
  }
  throw Error("Expected invalid JSON");
}
it("recognizes valid layouts and escaped strings", () => {
  for (const value of [
    peaceStory,
    sdkExample,
    { text: '\"},]\\\\', data: [{}, [], false, null, 1e25] },
  ])
    expect(inspectSource(JSON.stringify(value))).toEqual([]);
});
it("rejects escaped duplicate keys before overwriting values", () => {
  const raw = '{"name":"first","na\\u006de":"second"}';
  expect(inspectSource(raw)[0]).toMatchObject({
    path: "$.name",
    at: raw.lastIndexOf('"na'),
  });
});
it("locates multiple errors by page and child index", () => {
  const raw = JSON.stringify({
    pages: [
      {
        layout: {
          tag: "div",
          children: [
            { tag: "p", style: { "font-size": "14px" } },
            { tag: "script" },
          ],
        },
      },
    ],
  });
  expect(inspectSource(raw).map((i) => i.path)).toEqual([
    "$.pages[0].layout.children[0].style.font-size",
    "$.pages[0].layout.children[1].tag",
  ]);
});
it("repairs a single supported style spelling and rejects collisions", () => {
  const raw = JSON.stringify(sdkExample).replace('"fontSize"', '"font-size"');
  expect(suggestRepair(raw, undefined, inspectSource(raw))?.fixed).toBe(
    JSON.stringify(sdkExample),
  );
  const collision = raw.replace('"font-size"', '"fontSize":"12px","font-size"');
  expect(
    suggestRepair(collision, undefined, inspectSource(collision)),
  ).toBeUndefined();
});
it("validates proposed edits and preserves all string content", () => {
  for (const raw of [
    valid.slice(0, -1) + ",}",
    valid.slice(0, -1),
    valid.replace(',"base"', '"base"'),
    valid.slice(0, -1) + "]",
    valid.slice(0, -1) + "]}",
  ]) {
    const result = check(raw);
    expect(result.suggestion?.fixed).toBe(valid);
    expect(
      validatedStudioPackage(JSON.parse(result.suggestion!.fixed)).slug,
    ).toBe(peaceStory.slug);
  }
});
it("never recommends a syntax-only fix for an invalid package", () => {
  expect(check('{"bad":true,}').suggestion).toBeUndefined();
});
it("points to an event attribute and keeps its value out of the repair prompt", () => {
  const raw = JSON.stringify({
    layout: { tag: "div", children: [{ tag: "p", onClick: "secretAction()" }] },
  });
  const issues = inspectSource(raw);
  expect(issues[0].path).toBe("$.layout.children[0].onClick");
  expect(issues[0].at).toBe(raw.indexOf('"onClick"'));
  const report = importReport(raw, new Error("invalid"), issues);
  expect(report.repair).not.toContain("secretAction");
  expect(report.suggestion).toBeUndefined();
});
