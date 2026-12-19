import type { TemplatePackage, TemplatePackageManifest } from "./template-types";

export type CustomerTemplateSummary = Pick<
  TemplatePackageManifest,
  "id" | "slug" | "version" | "name" | "description" | "category" | "tags" | "useCases" | "editorModes" | "modeReadiness"
>;

export type TemplateCatalogueFilters = {
  query?: string;
  category?: "business" | "education";
};

export function toCustomerTemplateSummary(template: TemplatePackage): CustomerTemplateSummary | null {
  if (template.manifest.publicationStatus !== "published") return null;
  const { id, slug, version, name, description, category, tags, useCases, editorModes, modeReadiness } = template.manifest;
  return { id, slug, version, name, description, category, tags: [...tags], useCases: [...useCases], editorModes: [...editorModes], modeReadiness: { ...modeReadiness } };
}

export function filterCustomerTemplates(
  templates: readonly TemplatePackage[],
  filters: TemplateCatalogueFilters = {},
): CustomerTemplateSummary[] {
  const query = filters.query?.trim().toLocaleLowerCase() ?? "";
  return templates
    .map(toCustomerTemplateSummary)
    .filter((item): item is CustomerTemplateSummary => item !== null)
    .filter((item) => !filters.category || item.category === filters.category)
    .filter((item) => !query || [item.name, item.description, item.category, ...item.tags, ...item.useCases]
      .some((value) => value.toLocaleLowerCase().includes(query)));
}
