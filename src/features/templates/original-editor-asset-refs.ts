const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EDITOR_ASSET_ID = /^ast_([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const ASSET_FIELD = /(?:assetId|AssetId)$/;
export function toEditorAssetReference(value: string): string {
  if (value.startsWith("ast_") || !UUID.test(value)) return value;
  return "ast_" + value;
}
export function mapSiteAssetReferences<T>(value: T, direction: "editor" | "storage"): T {
  const visit = (current: unknown, key = ""): unknown => {
    if (typeof current === "string" && ASSET_FIELD.test(key)) {
      if (direction === "editor") return toEditorAssetReference(current);
      const match = EDITOR_ASSET_ID.exec(current);
      return match ? match[1] : current;
    }
    if (Array.isArray(current)) return current.map((item) => visit(item));
    if (current && typeof current === "object") return Object.fromEntries(
      Object.entries(current as Record<string, unknown>).map(([childKey, child]) => [childKey, visit(child, childKey)])
    );
    return current;
  };
  return visit(value) as T;
}
