import type { SiteSummary } from "./site-types";

export type WorkspaceSiteFilter = "all" | "published" | "draft" | "expired" | "unconfirmed";
export type WorkspaceSiteSort = "updated" | "name" | "status";
export type WorkspaceSiteCategory = "published" | "draft" | "expired" | "pending" | "unknown";

const NAME_COLLATOR = new Intl.Collator("en-IN", { numeric: true, sensitivity: "base" });

/** Keep the card, filter, count and sort lifecycle interpretation identical. */
export function getWorkspaceSiteCategory(status: string, deletionPending = false): WorkspaceSiteCategory {
  if (deletionPending) return "pending";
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

export function getWorkspaceSitePublicPath(site: SiteSummary): string {
  return "/s/" + encodeURIComponent(site.publicSlug ?? site.id);
}

function normalizeSearchValue(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  if (trimmed.startsWith("/")) {
    const path = trimmed.split(/[?#]/, 1)[0].replace(/\/$/, "");
    try { return decodeURIComponent(path); } catch { return path; }
  }
  try {
    const parsed = new URL(trimmed.includes("://") ? trimmed : "https://" + trimmed);
    if (parsed.pathname !== "/") return decodeURIComponent(parsed.pathname).replace(/\/$/, "");
  } catch {
    // Treat ordinary names, slugs and partial paths as text.
  }
  return trimmed;
}

export function matchesWorkspaceSiteFilter(site: SiteSummary, filter: WorkspaceSiteFilter): boolean {
  if (filter === "all") return true;
  const category = getWorkspaceSiteCategory(site.status, Boolean(site.deletion));
  if (filter === "unconfirmed") return category === "pending" || category === "unknown";
  return category === filter;
}

export function matchesWorkspaceSiteSearch(site: SiteSummary, rawQuery: string): boolean {
  const query = normalizeSearchValue(rawQuery);
  if (!query) return true;
  const publicPath = getWorkspaceSitePublicPath(site).toLowerCase();
  const templateName = ({
    biostudio: "BioStudio",
    tpl_biostudio_v1: "BioStudio",
    skillbridge: "My SkillBridge",
    tpl_skillbridge_education_v1: "My SkillBridge",
    tpl_rentanything_auto_v1: "RentAnything",
    tpl_gym_membership_manager_v1: "Gym Membership Manager",
  } as Record<string, string>)[site.templateId] ?? "Website";
  const searchable = [
    site.name,
    site.slug,
    site.templateId,
    templateName,
    site.publicId,
    site.publicSlug ?? "",
    publicPath,
  ].map(value => value.toLowerCase());
  return searchable.some(value => value.includes(query) || value.includes(query.replace(/^\/s\//, "")));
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
      unknown: 1,
      expired: 2,
      draft: 3,
      published: 4,
    };
    return priority[getWorkspaceSiteCategory(a.status, Boolean(a.deletion))]
      - priority[getWorkspaceSiteCategory(b.status, Boolean(b.deletion))]
      || Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      || NAME_COLLATOR.compare(a.name, b.name);
  }

  const aTime = Date.parse(a.updatedAt);
  const bTime = Date.parse(b.updatedAt);
  const aValid = Number.isFinite(aTime);
  const bValid = Number.isFinite(bTime);
  if (aValid !== bValid) return aValid ? -1 : 1;
  if (aValid && bValid && aTime !== bTime) return bTime - aTime;
  return NAME_COLLATOR.compare(a.name, b.name) || a.id.localeCompare(b.id);
}

export function countWorkspaceSiteCategories(sites: SiteSummary[]) {
  return sites.reduce((counts, site) => {
    counts[getWorkspaceSiteCategory(site.status, Boolean(site.deletion))] += 1;
    return counts;
  }, { published: 0, draft: 0, expired: 0, pending: 0, unknown: 0 });
}
