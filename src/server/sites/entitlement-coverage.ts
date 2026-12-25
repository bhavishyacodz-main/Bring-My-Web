export type EntitlementPeriod = {
  startsAt: string;
  expiresAt: string;
};

/**
 * Return the end of the entitlement coverage that is continuous from now.
 * Future periods separated by a gap are deliberately excluded.
 */
export function getContinuousEntitlementExpiry(
  periods: EntitlementPeriod[],
  now: number,
): number | null {
  if (!Number.isFinite(now)) return null;
  const ordered = periods
    .map(period => ({ startsAt: Date.parse(period.startsAt), expiresAt: Date.parse(period.expiresAt) }))
    .filter(period => Number.isFinite(period.startsAt) && Number.isFinite(period.expiresAt) && period.expiresAt > period.startsAt)
    .sort((left, right) => left.startsAt - right.startsAt || left.expiresAt - right.expiresAt);

  let coverageEnd = now;
  let hasCoverage = false;
  for (const period of ordered) {
    if (period.expiresAt <= now) continue;
    if (period.startsAt > coverageEnd) break;
    if (period.expiresAt > coverageEnd) {
      coverageEnd = period.expiresAt;
      hasCoverage = true;
    }
  }
  return hasCoverage ? coverageEnd : null;
}
