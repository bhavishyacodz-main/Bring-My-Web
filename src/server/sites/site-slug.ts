export function makeSiteSlug(name: string, uuid = crypto.randomUUID()): string {
  const base =   const base = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 31).replace(/-+$/g, "") || "website";
  const suffix = uuid.replace(/-/g, "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(suffix)) {
    throw new Error("A valid UUID is required to generate a site slug.");
  }
  return base + "-" + suffix;
}
