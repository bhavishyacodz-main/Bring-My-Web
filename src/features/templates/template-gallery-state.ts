import type { SiteSummary } from "@/features/sites/site-types";

export type TemplateGallerySiteLifecycle = "deletion-pending" | "published" | "draft" | "expired" | "unknown";

export function getTemplateGallerySiteLifecycle(
  site: Pick<SiteSummary, "status" | "deletion">,
): TemplateGallerySiteLifecycle {
  if (site.deletion) return "deletion-pending";
  if (site.status === "published") return "published";
  if (site.status === "draft") return "draft";
  if (site.status === "expired") return "expired";
  return "unknown";
}

export function getTemplateGallerySiteLifecycleLabel(
  site: Pick<SiteSummary, "status" | "deletion">,
): string {
  switch (getTemplateGallerySiteLifecycle(site)) {
    case "deletion-pending": return "Deletion requested";
    case "published": return "Published website";
    case "draft": return "Private draft";
    case "expired": return "Publishing expired";
    case "unknown": return "Website status unavailable";
  }
}
