export const SERVICES_DESIGNS = Object.freeze([
  { id: "cards", name: "Classic service cards", description: "Three balanced cards for a clear service overview.", category: "Balanced" },
  { id: "icon-list", name: "Icon-led list", description: "A compact list that keeps attention on service names and details.", category: "Compact" },
  { id: "image-cards", name: "Image showcase", description: "Larger visual cards for services with their own images.", category: "Visual" },
  { id: "numbered", name: "Numbered steps", description: "An ordered, editorial presentation for a service process.", category: "Editorial" },
  { id: "featured", name: "Featured service", description: "Give the first service extra emphasis, with supporting cards beside it.", category: "Featured" },
  { id: "minimal", name: "Minimal columns", description: "A light, text-first grid with less card framing.", category: "Minimal" }
]);

/** Change only the Services layout; preserve customer-authored fields, collection IDs and assets. */
export function applyServicesDesign(section, designId) {
  const design = SERVICES_DESIGNS.find((item) => item.id === designId);
  if (!section || section.type !== "services") throw new TypeError("Choose the existing Services section.");
  if (!design) throw new TypeError("Choose a registered Services design.");
  return { ...section, props: { ...(section.props || {}), layoutVariant: design.id } };
}
