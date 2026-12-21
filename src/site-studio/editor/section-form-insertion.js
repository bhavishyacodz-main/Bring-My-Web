/** Insert or replace a repeatable form without disturbing the remaining sections. */
export function placeSectionForm(document, section, { mode = "add", anchorId = "" } = {}) {
  if (!document || !Array.isArray(document.sections) || section?.type !== "universal_form") throw new TypeError("A site document and form are required.");
  const anchor = document.sections.findIndex(item => item.id === anchorId);
  if (mode === "replace") {
    if (anchor < 0 || !["enquiry_form", "universal_form"].includes(document.sections[anchor].type)) return document;
    const original = document.sections[anchor];
    return { ...document, sections: document.sections.map((item,index) => index === anchor ? { ...section, id: original.id, enabled: original.enabled !== false } : item) };
  }
  if (mode !== "add") throw new TypeError("Unknown form insertion mode.");
  if (document.sections.some(item => item.id === section.id)) return document;
  const next = [...document.sections];
  const footer = next.findIndex(item => item.type === "footer");
  const boundary = footer < 0 ? next.length : footer;
  const position = anchor >= 0 && next[anchor].type !== "footer" ? Math.min(anchor + 1, boundary) : boundary;
  next.splice(position, 0, section);
  return { ...document, sections: next };
}
