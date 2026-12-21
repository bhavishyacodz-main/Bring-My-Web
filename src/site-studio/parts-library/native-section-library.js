const CATALOG = Object.freeze({
  hero: { category: "Home", name: "Hero", description: "A clear headline, introduction and primary action." },
  about: { category: "Business", name: "About", description: "Tell visitors who you are and what makes your business different." },
  services: { category: "Business", name: "Services", description: "Show the services your business provides." },
  products: { category: "Business", name: "Products", description: "Present products with descriptions and prices." },
  pricing: { category: "Business", name: "Pricing", description: "Explain packages, plans and what is included." },
  gallery: { category: "Media", name: "Gallery", description: "Display photos of your work, products or space." },
  portfolio: { category: "Media", name: "Portfolio", description: "Showcase selected projects and completed work." },
  testimonials: { category: "Trust", name: "Testimonials", description: "Share genuine customer feedback." },
  faq: { category: "Trust", name: "FAQs", description: "Answer common questions before customers contact you." }
});

const clone = (value) => JSON.parse(JSON.stringify(value));
const safeSuffix = () => (typeof crypto !== "undefined" && crypto.randomUUID
  ? crypto.randomUUID().replace(/-/g, "").slice(0, 8)
  : Math.random().toString(36).slice(2, 10)).toLowerCase().padEnd(8, "0");

function refreshNestedIds(value, prefix) {
  if (Array.isArray(value)) return value.map((item, index) => {
    if (!item || typeof item !== "object") return item;
    const next = refreshNestedIds(item, prefix + "_" + (index + 1));
    if (Object.prototype.hasOwnProperty.call(next, "id")) next.id = prefix.slice(-18) + "_" + (index + 1);
    return next;
  });
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, refreshNestedIds(child, prefix + "_" + key.slice(0, 4))]));
}

/** Build only registered, optional package sections from schema-owned defaults. */
export function listAddableNativeSections(manifest, document) {
  const present = new Set((document?.sections || []).map((section) => section.type));
  return (manifest?.sections || [])
    .filter((definition) => definition.required === false && definition.singleton !== false && !definition.stackModeOnly && !present.has(definition.type) && CATALOG[definition.type])
    .map((definition) => ({ type: definition.type, ...CATALOG[definition.type] }));
}

export function createNativeSection(definition) {
  if (!definition || typeof definition.type !== "string" || !CATALOG[definition.type] || definition.required !== false || definition.singleton === false || definition.stackModeOnly) {
    throw new TypeError("Choose a registered optional singleton section.");
  }
  if (!definition.defaultProps || typeof definition.defaultProps !== "object" || Array.isArray(definition.defaultProps)) {
    throw new TypeError("The selected section has no safe starter content.");
  }
  const id = "sec_" + definition.type + "_" + safeSuffix();
  const props = refreshNestedIds(clone(definition.defaultProps), id);
  return { id, type: definition.type, enabled: true, props };
}
