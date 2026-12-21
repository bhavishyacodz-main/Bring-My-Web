const FORBIDDEN_PATH_PARTS = new Set(["__proto__", "prototype", "constructor"]);

export function resolveSimpleEditorPreviewSelection(manifest, document, sectionId, rendererPath) {
  if (!manifest || !document || typeof sectionId !== "string" || typeof rendererPath !== "string") return null;
  if (!rendererPath.startsWith("props.")) return null;
  const parts = rendererPath.split(".");
  if (parts.some((part) => !part || FORBIDDEN_PATH_PARTS.has(part))) return null;

  const section = (document.sections || []).find((item) =>
    item && (item.id === sectionId || item.type === sectionId || ("sec_" + item.type) === sectionId)
  );
  if (!section) return null;
  const definition = (manifest.sections || []).find((item) => item.type === section.type);
  if (!definition || !Array.isArray(definition.editor)) return null;

  for (const field of definition.editor) {
    if (field.path === rendererPath) {
      return { sectionId: section.id, sectionType: section.type, fieldId: field.id, itemId: null, itemFieldId: null };
    }
    if (field.control !== "collection" || typeof field.path !== "string") continue;
    const prefix = field.path + ".@";
    if (!rendererPath.startsWith(prefix)) continue;
    const remainder = rendererPath.slice(prefix.length);
    const separator = remainder.indexOf(".");
    if (separator < 1) continue;
    const itemId = remainder.slice(0, separator);
    const itemPath = remainder.slice(separator + 1);
    const itemField = field.collection?.itemFields?.find((candidate) => (candidate.path || candidate.id) === itemPath);
    if (!itemField) continue;
    const collectionPath = field.path.slice("props.".length).split(".");
    const collection = collectionPath.reduce((current, key) => current?.[key], section.props);
    const idKey = field.collection?.idKey || "id";
    if (!Array.isArray(collection) || !collection.some((item) => item?.[idKey] === itemId)) return null;
    return {
      sectionId: section.id,
      sectionType: section.type,
      fieldId: field.id,
      itemId,
      itemFieldId: itemField.id
    };
  }
  return null;
}
