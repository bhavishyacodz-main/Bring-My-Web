import { fieldName } from "./edit-guide";
import { inspectLayout, setFieldText, type Block } from "./layout";

function collect(layout: Block, include: (node: Block) => boolean) {
  const entries: { node: Block; path: string }[] = [];
  function visit(node: Block, path: string) {
    if (include(node)) entries.push({ node, path });
    node.children?.forEach((child, i) => visit(child, path + "-" + i));
  }
  visit(layout, "root");
  return entries;
}

export const textNodes = (layout: Block) => collect(layout, node => node.text !== undefined);
export const photoNodes = (layout: Block) => collect(layout, node => node.tag === "photo");

export function configurePhoto(layout: Block, path: string, source: string, used: string[]) {
  const next = structuredClone(layout);
  const entries = photoNodes(next);
  const node = entries.find(entry => entry.path === path)?.node;
  if (!node) throw Error("Select a photo.");
  if (source) {
    if (node.slot && entries.some(entry => entry.node.photoRef === node.slot))
      throw Error("Separate the copies of this photo first.");
    if (source === node.slot || !entries.some(entry => entry.node.slot === source))
      throw Error("Choose a different photo on this page.");
    node.photoRef = source;
    delete node.slot;
    delete node.defaultImageUrl;
  } else if (node.photoRef) {
    const original = entries.find(entry => entry.node.slot === node.photoRef)?.node;
    if (original?.defaultImageUrl) node.defaultImageUrl = original.defaultImageUrl;
    let i = 1;
    while (used.includes("photo-" + i) || entries.some(e => e.node.slot === "photo-" + i)) i++;
    node.slot = "photo-" + i;
    delete node.photoRef;
  }
  inspectLayout(next);
  return next;
}

export function fieldManifest(layout: Block) {
  const { fields, targets, photos } = inspectLayout(layout);
  const images = photoNodes(layout);
  const paths = new Map(textNodes(layout).map(({ node, path }) => [node, path]));
  return {
    version: 1,
    images: photos.map(photo => ({
      id: photo.slot!, type: "image" as const, label: photo.label ?? photo.slot!,
      defaultValue: photo.defaultImageUrl ?? null,
      targets: images.filter(({node}) => (node.slot ?? node.photoRef) === photo.slot).map(entry => entry.path),
    })),
    fields: fields.map((field, index) => ({
      id: field.fieldId ?? "auto:" + paths.get(field),
      type: "text" as const,
      label: fieldName(field, index),
      group: field.group ?? "Page content",
      defaultValue: field.text!,
      required: !!field.required,
      maxLength: field.maxLength ?? 1600,
      targets: targets.get(field)!.map(node => paths.get(node)!),
    })),
  };
}

// Values always address a particular immutable page layout. Never merge into the template.
export function personalize(layout: Block, values: Record<string, string>) {
  const next = structuredClone(layout);
  const { fields } = fieldManifest(next);
  const indexes = new Map(fields.map((field, i) => [field.id, i]));
  for (const [id, value] of Object.entries(values)) {
    const index = indexes.get(id);
    if (index === undefined) throw Error("Unknown field " + id);
    setFieldText(next, index, value);
  }
  return next;
}

export function configureField(layout: Block, path: string, settings: {
  mode: "locked" | "editable" | "linked"; source: string;
  label: string; group: string; required: boolean; maxLength: number;
}) {
  const next = structuredClone(layout);
  const entries = textNodes(next);
  const node = entries.find(item => item.path === path)?.node;
  if (!node) throw Error("Select a text block.");
  const copies = entries.filter(item => node.fieldId && item.node.bind === node.fieldId);
  if (copies.length && settings.mode !== "editable") throw Error("Unlink the copies of this field first.");
  delete node.bind;
  delete node.required;
  delete node.maxLength;
  delete node.editable;
  if (settings.mode !== "editable") delete node.fieldId;
  if (settings.mode === "locked") node.editable = false;
  if (settings.mode === "editable") {
    node.required = settings.required;
    node.maxLength = settings.maxLength;
    node.label = settings.label.trim();
    node.group = settings.group.trim() || "Page content";
  }
  if (settings.mode === "linked") {
    const source = entries.find(item => item.path === settings.source)?.node;
    if (!source || source === node || source.bind || source.editable === false)
      throw Error("Choose another editable field as the source.");
    if (!source.fieldId) {
      let id = "field-" + settings.source;
      while (entries.some(item => item.node.fieldId === id)) id += "-1";
      source.fieldId = id;
    }
    node.bind = source.fieldId;
    node.text = source.text;
  }
  inspectLayout(next);
  return next;
}
