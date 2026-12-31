import { describe, expect, it } from "vitest";
import { designFor, documentFor, instantPackage } from "@/features/templates/instant/model";
import { readBirthday } from "@/features/templates/instant/birthday-model";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import { collectSiteAssetIds } from "@/server/media/asset-references";

const design = designFor("birthday-surprise")!;
const pkg = instantPackage(design);
describe("Birthday Surprise 1.1.0", () => {
  it("keeps legacy drafts valid and doesn't put example details in a new draft", () => {
    const draft = documentFor(design);
    expect(pkg.manifest.version).toBe("1.1.0");
    expect(validateTemplateDocument(draft,pkg).valid).toBe(true);
    expect(readBirthday(draft).notes).toEqual([]);
    expect(readBirthday(draft).recipient).toBe("");
    expect(design.plans).toEqual([[3,29],[7,59]]);
  });
  it("accepts the preview and rejects malformed themes and oversized lists", () => {
    const draft=documentFor(design,true);
    expect(validateTemplateDocument(draft,pkg).valid).toBe(true);
    draft.sections[0].props.birthdayTheme="other";
    expect(validateTemplateDocument(draft,pkg).valid).toBe(false);
    draft.sections[0].props.birthdayTheme="romantic-rose";
    draft.sections[0].props.birthdayNotes=Array.from({length:7},(_,i)=>({id:String(i),front:"Hi",back:"Hello"}));
    expect(validateTemplateDocument(draft,pkg).valid).toBe(false);
  });
  it("uses normal site media references for memories", () => {
    const draft=documentFor(design);
    draft.sections[0].props.birthdayMemories=[{id:"memory",assetId:"10000000-0000-4000-8000-000000000001",caption:"A photo"}];
    expect(validateTemplateDocument(draft,pkg).valid).toBe(true);
    expect(collectSiteAssetIds(draft)).toEqual(["10000000-0000-4000-8000-000000000001"]);
  });
});
