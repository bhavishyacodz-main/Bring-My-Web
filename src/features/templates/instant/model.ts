import designs from "./designs.json";
import { birthdayProperties, birthdaySample } from "./birthday-model";
import type { TemplatePackage, SiteDocument } from "../template-types";
export const instant = designs.map((d) => ({
  ...d,
  id: "tpl_" + d.slug.replaceAll("-", "_") + "_v1",
}));
export type Design = (typeof instant)[number];
export const designFor = (id: string) =>
  instant.find((d) => d.id === id || d.slug === id);
export const keys = [
  "heading",
  "subtitle",
  "body",
  "details",
  "extra",
  "contact",
  "heroImageAssetId",
] as const;
export function documentFor(d: Design, preview = false): SiteDocument {
  const values = preview ? d.sample : [d.name];
  return {
    site: { title: values[0], description: "" },
    sections: [
      {
        id: "hero",
        type: "hero",
        enabled: true,
        props: { ...Object.fromEntries(keys.map((k, i) => [k, values[i] ?? ""])), ...(d.slug === "birthday-surprise" && preview ? birthdaySample : {}) },
      },
    ],
    registration: { fields: [] },
    metadata: {},
  };
}
export function instantPackage(d: Design): TemplatePackage {
  const version = d.slug === "birthday-surprise" ? "1.1.0" : "1.0.0";
  const propsSchema = {
    type: "object" as const,
    additionalProperties: false,
    required: [...keys],
    properties: { ...Object.fromEntries(
      keys.map((k, i) => [
        k,
        {
          type: "string" as const,
          maxLength: i === 0 ? 120 : i === 1 ? 180 : i >= 5 ? 120 : 1600,
        },
      ]),
    ), ...(d.slug === "birthday-surprise" ? birthdayProperties : {}) },
  };
  return {
    manifest: {
      id: d.id,
      slug: d.slug,
      name: d.name,
      version,
      documentSchemaVersion: 2,
      category: "business",
      description: d.description,
      tags: [d.intent, d.name],
      useCases: [d.intent],
      sourceStatus: "active",
      publicationStatus: "published",
      editorMode: "easy",
      capabilities: { enquiries: !!d.inbox },
      source: { kind: "native", directory: "instant" },
    },
    schema: {
      rendererCompatibility: { minimum: "1.0.0" },
      themeTokens: {},
      professionalEditing: {
        contractVersion: 1,
        capabilities: {
          sectionOrdering: true,
          sectionVisibility: true,
          elementSelection: true,
          elementGeometry: "read-only",
        },
      },
      assetPurposes: ["hero"],
      manifestFormatVersion: 1,
      packageId: d.id,
      packageVersion: version,
      documentSchemaVersion: 2,
      registration: { maxFields: 0 },
      sections: [
        {
          type: "hero",
          required: true,
          singleton: true,
          editor: [],
          defaultProps: documentFor(d).sections[0].props,
          propsSchema,
        },
      ],
    },
    defaultDocument: documentFor(d),
  };
}
