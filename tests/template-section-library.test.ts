import { describe, expect, it } from "vitest";
import { getTemplatePackage } from "../src/features/templates/template-registry";
import {
  applyReadyMadeSectionVariant,
  getReadyMadeSectionGroup,
  isReadyMadeSectionVariant,
  listReadyMadeSectionGroups
} from "../src/features/templates/section-library";

describe("template-isolated ready-made section library", () => {
  it("exposes only the requested template's section choices", () => {
    const bio = listReadyMadeSectionGroups("bio-studio");
    const skill = listReadyMadeSectionGroups("skillbridge-education");
    expect(bio.length).toBeGreaterThan(0);
    expect(skill.length).toBeGreaterThan(0);
    expect(bio.every((group) => group.templateId === "tpl_biostudio_v1")).toBe(true);
    expect(skill.every((group) => group.templateId === "tpl_skillbridge_education_v1")).toBe(true);
    expect(bio.some((group) => group.sectionType === "products-design")).toBe(true);
    expect(skill.some((group) => group.sectionType === "pricing")).toBe(true);
  });

  it("normalizes stable slugs and package IDs to the same catalogue", () => {
    expect(listReadyMadeSectionGroups("bio-studio")).toEqual(listReadyMadeSectionGroups("tpl_biostudio_v1"));
  });

  it("keeps variants scoped to their owning template and section", () => {
    expect(isReadyMadeSectionVariant("bio-studio", "hero", "split")).toBe(true);
    expect(isReadyMadeSectionVariant("skillbridge-education", "hero", "split")).toBe(false);
    expect(isReadyMadeSectionVariant("skillbridge-education", "services", "horizontal-editorial")).toBe(true);
    expect(isReadyMadeSectionVariant("bio-studio", "services", "horizontal-editorial")).toBe(false);
  });


  it("applies only a variant owned by the selected template and section", () => {
    const bio = getTemplatePackage("bio-studio")!.defaultDocument;
    const hero = bio.sections.find((section) => section.type === "hero")!;
    const other = bio.sections.find((section) => section.id !== hero.id)!;
    const next = applyReadyMadeSectionVariant(bio, "bio-studio", hero.id, "full-bleed");
    expect(next.sections.find((section) => section.id === hero.id)?.props.layoutVariant).toBe("full-bleed");
    expect(next.sections.find((section) => section.id === other.id)).toEqual(other);
    expect(hero.props.layoutVariant).not.toBe("full-bleed");
    expect(() => applyReadyMadeSectionVariant(bio, "skillbridge-education", hero.id, "centered")).toThrow();
    expect(() => applyReadyMadeSectionVariant(bio, "bio-studio", hero.id, "horizontal-editorial")).toThrow();
    expect(() => applyReadyMadeSectionVariant(bio, "bio-studio", "missing", "centered")).toThrow();
  });

  it("returns no choices for unknown templates and unknown section groups", () => {
    expect(listReadyMadeSectionGroups("not-registered")).toEqual([]);
    expect(getReadyMadeSectionGroup("bio-studio", "not-a-section")).toBeUndefined();
  });

  it("does not expose mutable internal variant arrays", () => {
    const group = getReadyMadeSectionGroup("bio-studio", "hero");
    expect(group).toBeDefined();
    expect(Object.isFrozen(group)).toBe(true);
    expect(Object.isFrozen(group!.variants)).toBe(true);
  });
});
