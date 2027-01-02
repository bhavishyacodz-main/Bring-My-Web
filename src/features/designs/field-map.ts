import { mappedImage } from "./image-map";
import type { Block } from "./layout";

export const mappingAttributes = [
  "data-bmw-field", "data-bmw-label", "data-bmw-type", "data-bmw-group",
  "data-bmw-required", "data-bmw-repeat", "data-bmw-bind", "data-bmw-maxlength",
];

export function checkId(id: unknown): asserts id is string {
  if (typeof id !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/.test(id) || id === "constructor" || id === "prototype")
    throw Error("Use a field ID starting with a lowercase letter, up to 64 lowercase letters, digits, - or _.");
}

export function validateMapping(node: Block) {
  if (node.fieldId === undefined && node.bind === undefined && node.maxLength === undefined) return;
  if (typeof node.text !== "string" || node.editable === false)
    throw Error("Map only editable text. Put annotations on a text-only element.");
  if (node.fieldId !== undefined) checkId(node.fieldId);
  if (node.bind !== undefined) {
    checkId(node.bind);
    if (node.fieldId !== undefined || node.required !== undefined || node.maxLength !== undefined)
      throw Error("A bound copy cannot declare its own field or validation rules.");
  }
  const limit = node.maxLength === undefined ? 1600 : node.maxLength;
  if (!Number.isInteger(limit) || limit < 1 || limit > 1600 || node.text.length > limit)
    throw Error("Choose a limit from 1 to 1600 that fits the current text.");
}

// Resolve after traversal so a reference may precede its definition.
export function resolveFields(nodes: Block[]) {
  const fields = nodes.filter(node => node.bind === undefined);
  const definitions = new Map<string, Block>();
  for (const field of fields) {
    if (!field.fieldId) continue;
    if (definitions.has(field.fieldId)) throw Error("Duplicate field " + field.fieldId + ". Use data-bmw-bind for a copy.");
    definitions.set(field.fieldId, field);
  }
  const targets = new Map(fields.map(field => [field, [field]]));
  for (const node of nodes) {
    if (!node.bind) continue;
    const field = definitions.get(node.bind);
    if (!field) throw Error("Missing field definition for " + node.bind + ".");
    if (field.text !== node.text) throw Error("Conflicting default text for " + node.bind + ". Match the originals or map separately.");
    targets.get(field)!.push(node);
  }
  return { fields, targets };
}

export function fieldIndex(fields: Block[], node: Block) {
  return node.bind ? fields.findIndex(field => field.fieldId === node.bind) : fields.indexOf(node);
}

export function applyAnnotations(el: HTMLElement, block: Block) {
  const get = (name: string) => el.getAttribute("data-bmw-" + name);
  if (block.text === undefined && !block.children && (get("field") !== null || get("bind") !== null)) block.text = "";
  if (get("repeat") !== null) {
    checkId(get("repeat"));
    block.group ??= get("repeat")!;
  }
  if (get("group") !== null) block.group = get("group")!;
  if (get("label") !== null) block.label = get("label")!;
  if (get("field") !== null) block.fieldId = get("field")!;
  if (get("bind") !== null) block.bind = get("bind")!;
  if (get("required") !== null) {
    if (!["", "true", "false"].includes(get("required")!)) throw Error("Use true or false for data-bmw-required.");
    block.required = get("required") !== "false";
  }
  if (get("maxlength") !== null) {
    if (!/^\d{1,4}$/.test(get("maxlength")!)) throw Error("Invalid data-bmw-maxlength.");
    block.maxLength = Number(get("maxlength"));
  }
  if (get("type") !== null && (get("type") !== "text" || block.text === undefined))
    throw Error("Only text mappings convert directly. Configure other types with a supported native control.");
  if (block.text !== undefined) {
    const section = el.closest("section,article,header,footer,main");
    const repeat = el.closest("[data-bmw-repeat]");
    block.group ??= (el.closest("[data-bmw-group]")?.getAttribute("data-bmw-group")
      ?? repeat?.getAttribute("data-bmw-repeat")
      ?? section?.querySelector("h1,h2,h3,h4")?.textContent?.trim().replace(/[<>]/g, "").slice(0,40)) || "Page content";
    if (block.fieldId && !block.label) block.label = block.fieldId.replace(/[-_]/g, " ").slice(0,60);
  }
  validateMapping(block);
}

// Only fill empty, plain targets in the disconnected import tree. Never rewrite source.
export function prepareBindings(root: DocumentFragment) {
  const definitions = new Map<string,string>();
  const images = new Map<string, string>();
  for (const el of root.querySelectorAll("[data-bmw-field],[data-bmw-bind]")) {
    if (el instanceof HTMLImageElement) {
      const photo = mappedImage(el);
      if (photo.slot) {
        if (images.has(photo.slot)) throw Error("Duplicate photo slot " + photo.slot + ".");
        images.set(photo.slot, photo.defaultImageUrl ?? "");
      }
      continue;
    }
    if (!(el instanceof HTMLElement) || el.children.length ||
        el.matches("script,style,template,noscript,iframe,title,textarea,object,svg,canvas,embed,video,audio,input,img,br,hr,link,meta"))
      throw Error("Map a text-only element. Keep scripts and media outside text mappings.");
    const id = el.getAttribute("data-bmw-field");
    if (id === null) continue;
    checkId(id);
    if (definitions.has(id)) throw Error("Duplicate field " + id + ". Use data-bmw-bind for a copy.");
    definitions.set(id, el.textContent ?? "");
  }
  for (const id of images.keys())
    if (definitions.has(id)) throw Error("Use separate text and image IDs for " + id + ".");
  for (const el of root.querySelectorAll("[data-bmw-bind]")) {
    const id = el.getAttribute("data-bmw-bind")!;
    checkId(id);
    if (el instanceof HTMLImageElement) {
      if (!images.has(id)) throw Error("Missing photo slot " + id + ".");
      if (el.getAttribute("src") && el.getAttribute("src") !== images.get(id))
        throw Error("Conflicting image for " + id + ". Leave the linked src empty.");
      continue;
    }
    if (!definitions.has(id)) throw Error("Missing field definition for " + id + ".");
    if (!el.textContent?.trim()) el.textContent = definitions.get(id)!;
  }
}
