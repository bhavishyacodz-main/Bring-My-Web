// Keep this contract aligned with the database alias CHECK constraint.
export function normalizePublicLinkSlug(input: string): string {
  return input.trim().toLowerCase();
}

export function isCustomPublicLinkSlug(value: string): boolean {
  return value.length >= 3 && value.length <= 48 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) &&
    !/-[a-f0-9]{8}$/.test(value) &&
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
}
