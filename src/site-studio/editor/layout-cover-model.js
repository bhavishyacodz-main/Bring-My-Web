const shapes = {
  cards:"cards", "icon-list":"list", "image-cards":"images", numbered:"numbered",
  featured:"featured", minimal:"minimal", columns:"cards", compact:"list",
  grid:"cards", masonry:"images", strip:"images", centered:"centered",
  "full-width":"featured", "compact-cards":"cards", list:"list",
  accordion:"list", split:"featured", "image-left":"featured",
};
const sample = {
  services:["Consultation","Custom solutions","Support"],
  products:["Product one","Product two","Product three"],
  pricing:["Starter","Standard","Premium"],
  testimonials:["Customer review","Customer review","Customer review"],
  faq:["Question one","Question two","Question three"],
  gallery:["Photo one","Photo two","Photo three"],
  portfolio:["Project one","Project two","Project three"],
};
const titleOf = item => {
  const candidates = typeof item === "string" ? [item] : [item?.title, item?.name, item?.heading, item?.label, item?.question, item?.alt, item?.caption];
  return candidates.find(value => typeof value === "string" && value.trim())?.trim() || "";
};
const collectionKeys = {
  services: ["services", "items", "cards"],
  products: ["products", "items", "cards"],
  pricing: ["plans", "items", "cards"],
  testimonials: ["testimonials", "reviews", "items", "cards"],
  faq: ["questions", "faqs", "items"],
  gallery: ["images", "photos", "items"],
  portfolio: ["projects", "items", "cards"],
  carousel: ["slides", "items", "cards"],
};
export function getLayoutCoverLabels(section) {
  const props = section?.props || {};
  const titles = (collectionKeys[section?.type] || ["items", "cards"])
    .map(key => Array.isArray(props[key]) ? props[key].map(titleOf).filter(Boolean).slice(0, 3) : [])
    .find(labels => labels.length > 0) || [];
  return titles.length ? titles : sample[section?.type] || ["Main content", "Details", "More information"];
}
export function getLayoutCoverShape(id, sectionType) {
  const key = String(id || "").toLowerCase();
  if (sectionType === "header" || sectionType === "footer") return /center/.test(key) ? "nav-centered" : /column/.test(key) ? "nav-columns" : "nav-inline";
  if (sectionType === "hero" || sectionType === "about") return /center|minimal|banner|full-width/.test(key) ? "intro-centered" : /image-left|image-first/.test(key) ? "intro-image-left" : "intro-split";
  if (sectionType === "enquiry_form" || sectionType === "universal_form") return /wide|split/.test(key) ? "form-split" : /minimal|compact/.test(key) ? "form-minimal" : "form-card";
  if (sectionType === "gallery") return /masonry/.test(key) ? "masonry" : /strip/.test(key) ? "strip" : "images";
  return shapes[key] || (/image|photo|masonry/.test(key) ? "images" : /list|compact|row|accordion|timeline/.test(key) ? "list" : /feature|split|wide|bento/.test(key) ? "featured" : /center/.test(key) ? "centered" : /minimal/.test(key) ? "minimal" : "cards");
}

export function getLayoutCoverTitle(section) {
  const props = section?.props || {};
  const title = [props.title, props.heading, props.headline, props.brandName].find(value => typeof value === "string" && value.trim());
  return title?.trim() || ({services:"Our services", enquiry_form:"Enquiry form", universal_form:"Contact form", contact_info:"Contact details"}[section?.type] || String(section?.type || "Page section").replaceAll("_"," "));
}

/** Preset-specific cover composition, separate from the legacy shape fallback. */
const PRESET_COVERS = Object.freeze({
 hero: {split:"intro-split",centered:"intro-centered",contained:"intro-contained","image-left":"intro-image-left","full-bleed":"intro-full",minimal:"intro-minimal",banner:"intro-banner","split-screen":"intro-split","centered-editorial":"intro-centered","dark-panel":"intro-dark","visual-showcase":"intro-showcase"},
 about: {split:"intro-split","image-first":"intro-image-left",centered:"intro-centered",card:"intro-contained",wide:"intro-banner",minimal:"intro-minimal","asymmetric-story":"intro-split","manifesto-metrics":"intro-metrics","founder-spotlight":"intro-image-left"},
 header: {classic:"nav-inline",centered:"nav-centered",compact:"nav-compact","solid-split":"nav-inline","transparent-float":"nav-float","cta-forward":"nav-cta","minimal-drawer":"nav-drawer"},
 footer: {classic:"nav-inline",centered:"nav-centered",columns:"nav-columns","multi-column":"nav-columns","minimal-editorial":"nav-centered","dark-agency-grid":"nav-dark"},
 services: {cards:"cards","icon-list":"list","image-cards":"images",numbered:"numbered",featured:"featured",minimal:"minimal","three-col-cards":"cards","four-col-compact":"dense","featured-grid":"featured","horizontal-editorial":"list","image-led-grid":"images"},
 carousel: {minimal:"minimal",modern:"cards",elegant:"elegant",editorial:"list",creative:"masonry","full-width":"featured","compact-cards":"dense"},
 trust_bar: {"capability-strip":"strip","workflow-cards":"cards","editorial-proof":"featured"},
 portfolio: {cards:"cards",featured:"featured",compact:"dense","bento-masonry":"masonry","case-study-deep":"featured","minimal-grid":"minimal","horizontal-rail":"strip"},
 why_choose_us: {"dark-cards":"dark-cards","numbered-pillars":"numbered","featured-principle":"featured"},
 testimonials: {cards:"cards",minimal:"minimal",featured:"featured","featured-spotlight":"featured","three-col-grid":"cards","horizontal-rail":"strip","compact-wall":"dense"},
 pricing: {cards:"cards",featured:"featured",compact:"dense","three-tier-cards":"cards","featured-retainer":"featured","scope-comparison-table":"table"},
 faq: {accordion:"list",cards:"cards",compact:"dense","split-accordion":"featured","two-col-grid":"two-col","compact-accordion":"list"},
 enquiry_form: {modern:"form-card",minimal:"form-minimal",wide:"form-split","split-consultation":"form-split","centered-card":"form-card","guided-form-card":"form-guided","compact-inline-bar":"form-inline"},
 final_cta: {"emerald-banner":"intro-banner","dark-editorial-card":"intro-dark","split-cta":"intro-split"},
 products: {cards:"cards",compact:"dense",featured:"featured",list:"list"},
 contact_info: {split:"featured",centered:"centered",compact:"list"},
 gallery: {grid:"images",masonry:"masonry",strip:"strip"}
});
export function getPresetCoverShape(id, sectionType) {
  const key = String(id || "").toLowerCase();
  return PRESET_COVERS[sectionType]?.[key] || getLayoutCoverShape(key, sectionType);
}
