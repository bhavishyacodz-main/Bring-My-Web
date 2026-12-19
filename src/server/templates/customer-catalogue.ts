import "server-only";

import { listPublishedTemplates } from "@/features/templates/template-registry";
import { filterCustomerTemplates, type CustomerTemplateSummary, type TemplateCatalogueFilters } from "@/features/templates/customer-catalogue";

export function listCustomerTemplates(filters: TemplateCatalogueFilters = {}): CustomerTemplateSummary[] {
  return filterCustomerTemplates(listPublishedTemplates(), filters);
}

export function getCustomerTemplate(slug: string) {
  return listPublishedTemplates().find((template) => template.manifest.slug === slug) ?? null;
}
