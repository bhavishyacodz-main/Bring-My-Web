import type { SiteSummary } from "./site-types";

export type WorkspaceSiteFilter = "all" | "published" | "draft" | "expired" | "unconfirmed";
export type WorkspaceSiteSort = "updated" | "name" | "status";
export type WorkspaceSiteCategory = "published" | "draft" | "expired" | "pending" | "unknown";

const NAME_COLLATOR = new Intl.Collator("en-IN", { numeric: true, sensitivity: "base" });

export function getWorkspaceSiteCategory(status: string): WorkspaceSiteCategory {
  if (status === "published" || status === "live") return "published";
  if (status === "draft") return "draft";
  if (status === "expired") return "expired";
  if (status === "payment_pending") return "pending";
  return "unknown";
}

export function getWorkspaceSiteStatusLabel(status: string): string {
  switch (getWorkspaceSiteCategory(status)) {
    case "published": return "Published";
    case "draft": return "Draft";
    case "expired": return "Expired";
    case "pending": return "Payment pending";
    case "unknown": return "Status unavailable";
  }
}

export function getWorkspaceSiteStatusTone(status: string): string {
  switch (getWorkspaceSiteCategory(status)) {
    case "published": return "published";
    case "draft": return "draft";
    case "expired": return "expired";
    case "pending": return "pending";
    case "unknown": return "unknown";
  }
}

export function matchesWorkspaceSiteFilter(site: SiteSummary, filter: WorkspaceSiteFilter): boolean {
  if (filter === "all") return true;
  const category = getWorkspaceSiteCategory(site.status);
  if (filter === "unconfirmed") return category === "pending" || category === "unknown";
  return category === filter;
}

export function matchesWorkspaceSiteSearch(site: SiteSummary, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  const publicPath = "/s/" + site.id;
  const templateName = ({
    biostudio: "BioStudio",
    tpl_biostudio_v1: "BioStudio",
    skillbridge: "My SkillBridge",
    tpl_skillbridge_education_v1: "My SkillBridge",
    tpl_rentanything_auto_v1: "RentAnything",
    tpl_gym_membership_manager_v1: "Gym Membership Manager",
  } as Record<string, string>)[site.templateId] ?? "Website";
  return [
    site.name,
    site.slug,
    site.templateId,
    templateName,
    site.publicId,
    publicPath,
  ].some((value) => value.toLowerCase().includes(query));
}

export function compareWorkspaceSites(
  a: SiteSummary,
  b: SiteSummary,
  sort: WorkspaceSiteSort,
): number {
  if (sort === "name") {
    return NAME_COLLATOR.compare(a.name, b.name) || a.id.localeCompare(b.id);
  }
  if (sort === "status") {
    const priority: Record<WorkspaceSiteCategory, number> = {
      pending: 0,
      expired: 1,
      draft: 2,
      published: 3,
      unknown: 4,
    };
    return priority[getWorkspaceSiteCategory(a.status)] - priority[getWorkspaceSiteCategory(b.status)]
      || a.id.localeCompare(b.id);
  }

  const aTime = Date.parse(a.updatedAt);
  const bTime = Date.parse(b.updatedAt);
  const aValid = Number.isFinite(aTime);
  const bValid = Number.isFinite(bTime);
  if (aValid !== bValid) return aValid ? -1 : 1;
  if (aValid && bValid && aTime !== bTime) return bTime - aTime;
  return a.id.localeCompare(b.id);
}

export function countWorkspaceSiteCategories(sites: SiteSummary[]) {
  return sites.reduce((counts, site) => {
    counts[getWorkspaceSiteCategory(site.status)] += 1;
    return counts;
  }, { published: 0, draft: 0, expired: 0, pending: 0, unknown: 0 });
}
