import { expect, it } from "vitest";
import { searchDesign } from "../src/features/designs/categories";

it("understands everyday searches without dropping meaningful terms", () => {
  expect(searchDesign("celebrations", "birthday for gf", [])).toBe(true);
  expect(searchDesign("registration", "I want to collect forms", [])).toBe(true);
  expect(searchDesign("food", "bar code menu", [])).toBe(true);
  expect(searchDesign("food", "QR menu", [])).toBe(true);
  expect(searchDesign("portfolios", "portfolio", [])).toBe(true);
  expect(searchDesign("profiles", "portfolio", [])).toBe(true);
  expect(searchDesign("profiles", "resume", ["Résumé"])).toBe(true);
  expect(searchDesign("food", "birthday for gf", [])).toBe(false);
  expect(searchDesign("shops", "QR code menu", [])).toBe(false);
});
