const FORBIDDEN_PATH_PARTS = new Set(["__proto__", "prototype", "constructor"]);

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneValue(item)]));
  }
  return value;
}

function pathParts(path) {
  const parts = String(path || "").split(".");
  if (!parts.length || parts.some((part) => !part || FORBIDDEN_PATH_PARTS.has(part))) {
    throw new Error("The collection field path is invalid.");
  }
  return parts;
}

function writePath(value, path, nextValue) {
  const parts = pathParts(path);
  const update = (current, index) => {
    const key = parts[index];
    if (index === parts.length - 1) return { ...current, [key]: nextValue };
    return { ...current, [key]: update(current?.[key] && typeof current[key] === "object" ? current[key] : {}, index + 1) };
  };
  return update(value, 0);
}

export function validateSimpleEditorCollectionDefinition(definition) {
  if (!definition || typeof definition !== "object") return "Collection settings are missing.";
  if (!Array.isArray(definition.itemFields) || definition.itemFields.length === 0) return "Add at least one item field to the collection settings.";
  const ids = new Set();
  const idKey = definition.idKey || "id";
  for (const field of definition.itemFields) {
    if (!field || typeof field.id !== "string" || !field.id.trim() || ids.has(field.id)) return "Collection item fields need unique IDs.";
    ids.add(field.id);
    if (!["text", "textarea", "number", "toggle", "select", "image-asset", "color", "link"].includes(field.control || "text")) {
      return "A collection item uses a control that is not supported yet.";
    }
    try {
      const parts = pathParts(field.path || field.id);
      if (parts[0] === idKey) return "Collection fields cannot edit the stable item ID.";
    } catch { return "A collection item has an unsafe field path."; }
    if ((field.control || "text") === "select" && !Array.isArray(field.options || field.enum)) return "A select field needs declared choices.";
  }
  const maxItems = definition.maxItems ?? 20;
  const minItems = definition.minItems ?? 0;
  if (!Number.isInteger(maxItems) || maxItems < 1 || !Number.isInteger(minItems) || minItems < 0 || minItems > maxItems) {
    return "Collection item limits are invalid.";
  }
  if (FORBIDDEN_PATH_PARTS.has(idKey)) return "The collection item ID key is invalid.";
  if (definition.itemDefaults != null && (typeof definition.itemDefaults !== "object" || Array.isArray(definition.itemDefaults))) return "Collection item defaults must be an object.";
  return null;
}

export function validateSimpleEditorCollectionItems(items, definition) {
  const error = validateSimpleEditorCollectionDefinition(definition);
  if (error) return error;
  if (!Array.isArray(items)) return "This saved value is not a collection.";
  const idKey = definition.idKey || "id";
  const ids = items.map((item) => item?.[idKey]);
  if (ids.some((id) => typeof id !== "string" || !id.trim())) return "One or more items are missing a stable ID. Existing content has not been changed.";
  if (new Set(ids).size !== ids.length) return "Some items have duplicate IDs. Existing content has not been changed.";
  if (items.length > (definition.maxItems ?? 20)) return "This collection exceeds its maximum item count.";
  return null;
}

function createItemId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "item_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
}

export function addSimpleEditorCollectionItem(items, definition, idFactory = createItemId) {
  const error = validateSimpleEditorCollectionDefinition(definition);
  if (error) throw new Error(error);
  if (!Array.isArray(items)) throw new Error("This collection's saved value is not a list. Your content was left unchanged.");
  const maxItems = definition.maxItems ?? 20;
  if (items.length >= maxItems) throw new Error("This collection has reached its " + maxItems + "-item limit.");
  const itemError = validateSimpleEditorCollectionItems(items, definition);
  if (itemError) throw new Error(itemError);
  const idKey = definition.idKey || "id";
  const next = cloneValue(definition.itemDefaults || {});
  if (!next || typeof next !== "object" || Array.isArray(next)) throw new Error("Collection item defaults must be an object.");
  const nextId = idFactory();
  if (typeof nextId !== "string" || !nextId.trim()) throw new Error("A valid item ID could not be created.");
  next[idKey] = nextId;
  if (items.some((item) => item && item[idKey] === next[idKey])) throw new Error("A unique item ID could not be created. Please try again.");
  return [...items, next];
}

export function updateSimpleEditorCollectionItem(items, definition, itemId, fieldId, nextValue) {
  const error = validateSimpleEditorCollectionDefinition(definition);
  if (error) throw new Error(error);
  if (!Array.isArray(items)) throw new Error("This collection's saved value is not a list.");
  const itemError = validateSimpleEditorCollectionItems(items, definition);
  if (itemError) throw new Error(itemError);
  const idKey = definition.idKey || "id";
  const requestedField = definition.itemFields.find((item) => item.id === fieldId);
  if (fieldId === idKey || requestedField && pathParts(requestedField.path || requestedField.id)[0] === idKey) {
    throw new Error("Collection fields cannot edit the stable item ID.");
  }
  const field = requestedField;
  if (!field) throw new Error("This collection field is not allowed.");
  return items.map((item) => item?.[idKey] === itemId
    ? writePath(item, field.path || field.id, nextValue)
    : item);
}

export function removeSimpleEditorCollectionItem(items, definition, itemId) {
  const error = validateSimpleEditorCollectionDefinition(definition);
  if (error) throw new Error(error);
  if (!Array.isArray(items)) throw new Error("This collection's saved value is not a list.");
  const itemError = validateSimpleEditorCollectionItems(items, definition);
  if (itemError) throw new Error(itemError);
  const minItems = definition.minItems ?? 0;
  if (items.length <= minItems) throw new Error("Keep at least " + minItems + " item(s) in this collection.");
  const idKey = definition.idKey || "id";
  return items.filter((item) => item?.[idKey] !== itemId);
}

export function moveSimpleEditorCollectionItem(items, definition, itemId, direction) {
  const error = validateSimpleEditorCollectionDefinition(definition);
  if (error) throw new Error(error);
  if (!Array.isArray(items)) throw new Error("This collection's saved value is not a list.");
  const itemError = validateSimpleEditorCollectionItems(items, definition);
  if (itemError) throw new Error(itemError);
  if (direction !== -1 && direction !== 1) throw new Error("Choose a valid move direction.");
  const idKey = definition.idKey || "id";
  const index = items.findIndex((item) => item?.[idKey] === itemId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
