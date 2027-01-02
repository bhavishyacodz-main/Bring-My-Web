import type { Block } from "./layout";

const labels: Record<string,string> = {
  h1:"Main title", h2:"Section heading", h3:"Heading", p:"Paragraph",
  small:"Caption", a:"Link text", counter:"Number",
};

export function fieldName(field: Block, index: number) {
  return field.label?.trim() || (labels[field.tag] || "Text") + " " + (index + 1);
}

export function fieldSections(fields: Block[]) {
  const groups = new Map<string, { field: Block; i: number }[]>();
  fields.forEach((field, i) => {
    const key = field.group?.trim() || "Page content";
    const items = groups.get(key) ?? [];
    items.push({ field, i });
    groups.set(key, items);
  });
  return Array.from(groups).flatMap(([group, items]) => {
    const pages = Math.ceil(items.length / 6);
    return Array.from({ length: pages }, (_, part) => ({
      name: pages > 1 ? group + " · " + (part + 1) + " of " + pages : group,
      items: items.slice(part * 6, part * 6 + 6),
    }));
  });
}

export function fieldWarnings(fields: Block[]) {
  const seen = new Set<string>();
  let unnamed = 0, repeated = 0, ungrouped = 0;
  for (const field of fields) {
    const group = field.group?.trim().toLowerCase();
    const label = field.label?.trim().toLowerCase();
    if (!group) ungrouped++;
    if (!label) { unnamed++; continue; }
    const key = JSON.stringify([group, label]);
    if (seen.has(key)) repeated++;
    seen.add(key);
  }
  return [
    unnamed && ("Missing field labels (" + unnamed + "). Name each field after what the customer edits."),
    repeated && ("Repeated labels in a section (" + repeated + "). Give each one a distinct name."),
    ungrouped && fields.length > 6 && ("Ungrouped fields (" + ungrouped + "). Add a group for each visible section."),
  ].filter((message): message is string => typeof message === "string");
}

export function firstIncomplete(fields: Block[]) {
  const required = fields.findIndex(f => f.required && !f.text?.trim());
  if (required >= 0) return required;
  return fields.length && !fields.some(f => f.text?.trim()) ? 0 : -1;
}

export function repairInstructions(pages: {fields: Block[]}[]) {
  const issues = pages.flatMap(({fields}, index) => {
    const warnings = fieldWarnings(fields);
    return warnings.length ? [(index === 0 ? "Home" : "Extra page " + index) + " — " + warnings.join(" ")] : [];
  });
  if (!issues.length) return "";
  return [
    "Revise the previous BringMyWeb SDK 1.8 JSON package. Return the complete JSON only, keeping version 2.",
    "Change only label and group on editable text nodes. Preserve existing meaningful labels and groups. Keep all visible text, links, styling, page order, forms, images, IDs and interactions unchanged.",
    "Use plain-language labels up to 60 characters, unique within each group. Group adjacent fields by visible section using names up to 40 characters. Aim for 2–6 fields per group.",
    ...issues,
  ].join("\n");
}
