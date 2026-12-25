export function selectNearestBackwardPage<T>(rows: readonly T[], pageSize: number): T[] {
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0) return [];
  return rows.slice(0, pageSize).reverse();
}
