export function collectSiteAssetIds(value: unknown): string[] {
  const ids = new Set<string>();
  const pending: unknown[] = [value];
  let visited = 0;
  while (pending.length) {
    const current = pending.pop();
    visited += 1;
    if (visited > 50_000) throw new Error("The document contains too many values to validate media references.");
    if (Array.isArray(current)) {
      for (const child of current) pending.push(child);
      continue;
    }
    if (!current || typeof current !== "object") continue;
    for (const [key, child] of Object.entries(current)) {
      if (/assetId$/i.test(key) && typeof child === "string" && child.trim()) ids.add(child.trim());
      if (child && typeof child === "object") pending.push(child);
    }
  }
  return [...ids];
}
