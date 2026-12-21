import { getTemplatePackage } from "./template-registry";
import {
  BIO_CONTACTS,
  BIO_FOOTERS,
  BIO_HEADERS,
  BIO_PRODUCTS,
  BIO_SECTION_LAYOUTS
} from "./packages/bio-studio/v1/design-presets.js";
import { SKILL_STYLES } from "./packages/skillbridge-education/v1/design-presets.js";

export interface ReadyMadeSectionVariant {
  id: string;
  label: string;
}

export interface ReadyMadeSectionGroup {
  templateId: string;
  sectionType: string;
  label: string;
  variants: readonly ReadyMadeSectionVariant[];
}

const choices = (values: readonly string[]): readonly ReadyMadeSectionVariant[] =>
  Object.freeze(values.map((id) => Object.freeze({
    id,
    label: id.replace(/[-_]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
  })));

const bioGroups: readonly ReadyMadeSectionGroup[] = [
  ...Object.entries(BIO_SECTION_LAYOUTS).map(([sectionType, variants]) => ({
    templateId: "tpl_biostudio_v1",
    sectionType,
    label: sectionType.replace(/\b\w/g, (letter) => letter.toUpperCase()),
    variants: choices(variants)
  })),
  { templateId: "tpl_biostudio_v1", sectionType: "header-design", label: "Header designs", variants: choices(BIO_HEADERS) },
  { templateId: "tpl_biostudio_v1", sectionType: "products-design", label: "Product layouts", variants: choices(BIO_PRODUCTS) },
  { templateId: "tpl_biostudio_v1", sectionType: "contact-design", label: "Contact layouts", variants: choices(BIO_CONTACTS) },
  { templateId: "tpl_biostudio_v1", sectionType: "footer-design", label: "Footer layouts", variants: choices(BIO_FOOTERS) }
];

const skillLayoutIds = new Map<string, Set<string>>();
for (const style of Object.values(SKILL_STYLES)) {
  for (const [sectionType, variant] of Object.entries(style.layouts)) {
    const variants = skillLayoutIds.get(sectionType) ?? new Set<string>();
    variants.add(variant);
    skillLayoutIds.set(sectionType, variants);
  }
}

const skillGroups: readonly ReadyMadeSectionGroup[] = [...skillLayoutIds.entries()].map(([sectionType, variants]) => ({
  templateId: "tpl_skillbridge_education_v1",
  sectionType,
  label: sectionType.replace(/\b\w/g, (letter) => letter.toUpperCase()),
  variants: choices([...variants].sort())
}));

const rentalGroups: readonly ReadyMadeSectionGroup[] = [
  { templateId: "tpl_rentanything_auto_v1", sectionType: "hero", label: "Trip introduction", variants: choices(["panorama", "compact"]) },
  { templateId: "tpl_rentanything_auto_v1", sectionType: "fleet", label: "Car selection", variants: choices(["cards", "list"]) }
];

const groups = Object.freeze([...bioGroups, ...skillGroups, ...rentalGroups].map((group) => Object.freeze({
  ...group,
  variants: Object.freeze([...group.variants])
})));

export function listReadyMadeSectionGroups(templateId: string): readonly ReadyMadeSectionGroup[] {
  if (!getTemplatePackage(templateId)) return [];
  const canonicalId = getTemplatePackage(templateId)?.manifest.id;
  return groups.filter((group) => group.templateId === canonicalId);
}

export function getReadyMadeSectionGroup(templateId: string, sectionType: string): ReadyMadeSectionGroup | undefined {
  return listReadyMadeSectionGroups(templateId).find((group) => group.sectionType === sectionType);
}

export function isReadyMadeSectionVariant(templateId: string, sectionType: string, variantId: string): boolean {
  return getReadyMadeSectionGroup(templateId, sectionType)?.variants.some((variant) => variant.id === variantId) ?? false;
}

export function applyReadyMadeSectionVariant(
  document: import("./template-types").SiteDocument,
  templateId: string,
  sectionId: string,
  variantId: string
): import("./template-types").SiteDocument {
  const section = document.sections.find((item) => item.id === sectionId);
  if (!section) throw new Error("The selected section is not part of this website.");
  if (!isReadyMadeSectionVariant(templateId, section.type, variantId)) {
    throw new Error("This design is not available for the selected template section.");
  }
  return {
    ...document,
    sections: document.sections.map((item) => item.id === sectionId
      ? { ...item, props: { ...item.props, layoutVariant: variantId } }
      : item)
  };
}
