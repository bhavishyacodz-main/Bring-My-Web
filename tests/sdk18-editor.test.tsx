import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { fieldSections, fieldWarnings, firstIncomplete, repairInstructions } from "@/features/designs/edit-guide";
import { FieldFinder } from "@/features/designs/field-finder";
import { sdkExample, sdkPrompt } from "@/features/designs/sdk-prompt";
import { inspectLayout } from "@/features/designs/layout";
import { validatedStudioPackage } from "@/features/designs/validate-draft";

it("keeps SDK 1.8 compatible with version 2 packages", () => {
  expect(sdkPrompt).toContain("Template SDK V1.8");
  const spec = validatedStudioPackage(sdkExample);
  expect(spec.version).toBe(2);
  expect(repairInstructions([inspectLayout(spec.layout!)])).toBe("");
});

it("breaks large imports into manageable groups without changing preview indexes", () => {
  const fields = Array.from({length: 15}, (_,i) => ({tag:"p",text:String(i),group:i===2?"Footer":"Body"}));
  const groups = fieldSections(fields);
  expect(groups.map(g=>g.items.length)).toEqual([6,6,2,1]);
  expect(groups.flatMap(g=>g.items).every(({field,i})=>field===fields[i])).toBe(true);
  expect(groups[0].name).toBe("Body · 1 of 3");
});

it("returns the first required field or the first field on an empty page", () => {
  expect(firstIncomplete([{tag:"p",text:"Hello"},{tag:"p",text:" ",required:true}])).toBe(1);
  expect(firstIncomplete([{tag:"p",text:""}])).toBe(0);
  expect(firstIncomplete([{tag:"p",text:"Done"}])).toBe(-1);
});

it("flags naming problems without copying customer text into the repair request", () => {
  const field = {tag:"h2",text:"Private value",label:"Private label",group:"Private group"};
  const fields = [field, field, {tag:"p",text:"Private value"}];
  expect(fieldWarnings(fields)).toHaveLength(2);
  const prompt = repairInstructions([{fields:[]},{fields}]);
  expect(prompt).toContain("Extra page 1");
  expect(prompt).not.toContain("Private");
});

it("gives the text finder an accessible label", () => {
  expect(renderToStaticMarkup(<FieldFinder pages={[]} jump={()=>{}}/>)).toContain("Find text on any page");
});
