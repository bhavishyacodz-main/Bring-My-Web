import { expect, it } from "vitest";
import {
  groups,
  topics,
  topicFor,
  searchDesign,
  matchesTopic,
} from "@/features/designs/categories";
import { starters } from "@/features/designs/starters";
import { parsePackage, seed, snapshot } from "@/features/designs/package";
import { instantPackage, designFor } from "@/features/templates/instant/model";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
it("routes existing templates, custom menus and accented search", () => {
  expect(topicFor("product-catalogue", undefined, true)).toBe("food");
  expect(topicFor("classlink")).toBe("education");
  expect(searchDesign("profiles", "resume", [])).toBe(true);
  expect(matchesTopic("profiles", "business")).toBe(false);
  expect(() => parsePackage({ ...starters[0], topic: "unknown" })).toThrow();
});
it("covers all three groups", () =>
  expect(new Set(starters.map((p) => topics[p.topic!][0]))).toEqual(
    new Set(Object.keys(groups)),
  ));
it.each(starters)("preserves $slug in the customer snapshot", (p) => {
  const doc = seed(parsePackage(p));
  expect(snapshot(doc, p.base)?.topic).toBe(p.topic);
  expect(
    validateTemplateDocument(doc, instantPackage(designFor(p.base)!)).valid,
  ).toBe(true);
});
