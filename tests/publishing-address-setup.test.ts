import { describe,it,expect } from "vitest";
import { readFileSync } from "node:fs";
import { formatIndiaDateTime } from "@/lib/format-india-date";
const read = (path:string)=>readFileSync(path,"utf8");
describe("publishing setup and hydration",()=>{
 it("uses a deterministic IST timestamp matching the reported hydration case",()=>{
  expect(formatIndiaDateTime("2027-01-01T08:16:20.090176+00:00")).toBe("1 Jan 2027, 1:46 PM IST");
  expect(formatIndiaDateTime("2026-12-31T20:30:00Z")).toBe("1 Jan 2027, 2:00 AM IST");
  expect(formatIndiaDateTime("invalid")).toBe("Date unavailable");
  expect(read("src/features/sites/site-deletion-recovery.tsx")).not.toContain("Intl.DateTimeFormat");
 });
 it("does not wrap a rendered website preview in an anchor",()=>{
  const source=read("src/features/designs/related.tsx");
  expect(source).toContain('<article className="bm-related-card"');
  expect(source.indexOf("<TemplatePreviewFrame")).toBeLessThan(source.indexOf('className="bm-related-card-link"'));
  expect(source).not.toContain("<Link key={t.href}");
 });
 it("offers address reservation in editor and checkout and blocks pending edits",()=>{
  expect(read("src/features/templates/publication-controls.tsx")).toContain("disabled={disabled || addressPending");
  expect(read("src/features/billing/billing-workspace.tsx")).toContain("disabled={!selectedPlan || addressPending");
  expect(read("src/features/sites/site-link-editor.tsx")).toContain("Reserve address");
  expect(read("src/features/sites/workspace-sites.tsx")).toContain("initiallyOpen={false}");
 });
});
