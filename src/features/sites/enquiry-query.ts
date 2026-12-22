export function resolveEnquirySiteFilter(value: string | string[] | undefined, allowedSiteIds: readonly string[]) {
  if (value === undefined || value === "") return { siteId: "", invalid: false };
  if (typeof value !== "string" || !allowedSiteIds.includes(value)) return { siteId: "", invalid: true };
  return { siteId: value, invalid: false };
}
