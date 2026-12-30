import { designFor, documentFor } from "@/features/templates/instant/model";
import "server-only";

import { listPublishedTemplates } from "@/features/templates/template-registry";
import {
  filterCustomerTemplates,
  type CustomerTemplateSummary,
  type TemplateCatalogueFilters,
} from "@/features/templates/customer-catalogue";

import { launchIds } from "@/features/templates/launch";
import {
  educationId,
  example,
  withAcademy,
} from "@/features/templates/classlink/model";

export function launchTemplates() {
  return listPublishedTemplates()
    .filter((p) => launchIds.includes(p.manifest.id))
    .map((p) =>
      p.manifest.id !== educationId
        ? (designFor(p.manifest.id) ? {...p,defaultDocument:documentFor(designFor(p.manifest.id)!,true)} : p)
        : {
            ...p,
            defaultDocument: withAcademy(p.defaultDocument, example),
            manifest: {
              ...p.manifest,
              slug: "classlink",
              name: "ClassLink",
              description:
                "Show your courses, fees and batch times. Receive admission enquiries in a private dashboard for your centre.",
              useCases: ["Tutors", "Coaching centres", "Training institutes"],
              tags: ["admissions", "education", "courses"],
            },
          },
    );
}

export function listCustomerTemplates(
  filters: TemplateCatalogueFilters = {},
): CustomerTemplateSummary[] {
  return filterCustomerTemplates(launchTemplates(), filters);
}

export function getCustomerTemplate(slug: string) {
  return (
    launchTemplates().find((template) => template.manifest.slug === slug) ??
    null
  );
}
