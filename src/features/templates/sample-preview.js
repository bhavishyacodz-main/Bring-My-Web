// Presentation-only sample assets. Never pass the returned display document to
// draft persistence, upload, validation, entitlement or publishing operations.
const SUPPORTED = new Set(["tpl_biostudio_v1", "tpl_skillbridge_education_v1", "tpl_gym_membership_manager_v1"]);
export const supportsSampleContent = packageId => SUPPORTED.has(packageId);
const PREFIX = "__bmw_sample_";
const ROOT = "/sample-content/";
// Fixed, curated external sources for private previews only. No arbitrary user URLs.
const PHOTO_URLS = Object.freeze({
  "shop-product": "https://images.pexels.com/photos/13292955/pexels-photo-13292955.jpeg?auto=compress&cs=tinysrgb&w=900",
  "shop-bracelet": "https://images.pexels.com/photos/11121558/pexels-photo-11121558.jpeg?auto=compress&cs=tinysrgb&w=900",
  "shop-service": "https://images.pexels.com/photos/9594430/pexels-photo-9594430.jpeg?auto=compress&cs=tinysrgb&w=1280",
  "academy-classroom": "https://images.pexels.com/photos/8199143/pexels-photo-8199143.jpeg?auto=compress&cs=tinysrgb&w=1280",
  "study": "https://images.pexels.com/photos/20593094/pexels-photo-20593094/free-photo-of-an-open-book-and-a-notebook-lying-next-to-a-laptop.jpeg?auto=compress&cs=tinysrgb&w=900",
  "mentor": "https://images.pexels.com/photos/6325933/pexels-photo-6325933.jpeg?auto=compress&cs=tinysrgb&w=900",
  "gym-training": "https://images.pexels.com/photos/1552242/pexels-photo-1552242.jpeg?auto=compress&cs=tinysrgb&w=1280",
  "gym-coaching": "https://images.pexels.com/photos/841130/pexels-photo-841130.jpeg?auto=compress&cs=tinysrgb&w=900"
});
const PHOTO_SLOTS = Object.freeze({"shop-product":"shop-product","shop-bracelet":"shop-bracelet","shop-service":"shop-service","academy-classroom":"study","study":"study","mentor":"mentor","gym-training":"gym-training","gym-coaching":"gym-coaching"});
export function sampleImageFallback(id) {
  if (typeof id !== "string" || !id.startsWith(PREFIX)) return undefined;
  const key = id.slice(PREFIX.length);
  return Object.hasOwn(PHOTO_SLOTS,key) ? ROOT + PHOTO_SLOTS[key] + ".svg" : undefined;
}
export function recoverSampleImage(event, id) {
  const fallback = sampleImageFallback(id);
  const target = event.currentTarget;
  if (fallback && target.getAttribute("src") !== fallback) {
    target.src = fallback;
    return true;
  }
  return false;
}
export function buildSamplePreview(packageId, document, assetUrls = {}, enabled = false) {
  if (!enabled || !supportsSampleContent(packageId) || !Array.isArray(document?.sections)) {
    return { document, assetUrls };
  }
  const urls = { ...assetUrls };
  const bio = packageId === "tpl_biostudio_v1";
  const gym = packageId === "tpl_gym_membership_manager_v1";
  const setImage = (props, field, illustration) => {
    if (!Object.hasOwn(props, field) || props[field]) return props;
    const id = PREFIX + illustration;
    urls[id] = Object.hasOwn(PHOTO_URLS, illustration) ? PHOTO_URLS[illustration] : ROOT + illustration + ".svg";
    return { ...props, [field]: id };
  };
  const sections = document.sections.map(section => {
    if (!section || section.enabled === false || !section.props) return section;
    let props = section.props;
    if (section.type === "header") props = setImage(props, "logoAssetId", bio ? "shop-logo" : gym ? "gym-coaching" : "academy-logo");
    if (section.type === "hero") props = setImage(props, "heroImageAssetId", bio ? "shop-service" : gym ? "gym-training" : "academy-classroom");
    if (section.type === "about") props = setImage(props, "imageAssetId", bio ? "shop-service" : gym ? "gym-coaching" : "academy-classroom");
    if (["products", "services", "portfolio"].includes(section.type) && Array.isArray(props.items)) {
      // Copy a display-only collection only when a sample image is inserted.
      // Existing customer images and unchanged sections retain their identity.
      let items = props.items;
      let insertedSampleImages = 0;
      props.items.forEach((item, i) => {
        if (!item || typeof item !== "object") return;
        const illustration = bio
          ? (section.type === "products" ? (insertedSampleImages % 2 === 0 ? "shop-product" : "shop-bracelet") : "shop-service")
          : gym ? "gym-coaching" : (section.type === "portfolio" ? "mentor" : "study");
        const next = setImage(item, "assetId", illustration);
        if (next === item) return;
        insertedSampleImages += 1;
        if (items === props.items) items = props.items.slice();
        items[i] = next;
      });
      if (items !== props.items) props = { ...props, items };
    }
    return props === section.props ? section : { ...section, props };
  });
  return { document: { ...document, sections }, assetUrls: urls };
}

/** Curated copy only for non-editable template catalogue previews. Never use for
 * an existing customer draft or as the input to create_site_draft. */
export function buildCatalogueSamplePreview(packageId, document, assetUrls = {}, enabled = false) {
  if (!enabled || !supportsSampleContent(packageId) || !Array.isArray(document?.sections)) return { document, assetUrls };
  if (packageId === "tpl_gym_membership_manager_v1") return buildSamplePreview(packageId, document, assetUrls, true);
  const bio = packageId === "tpl_biostudio_v1";
  const sections = document.sections.map(section => {
    if (!section || !section.props) return section;
    // Show the optional faculty section in the read-only catalogue example only.
    // Never enable a hidden section in a customer draft.
    const showFaculty = !bio && section.type === "portfolio" && Array.isArray(section.props.items) && section.props.items.length === 0;
    if (section.enabled === false && !showFaculty) return section;
    const p = section.props;
    let props = p;
    if (section.type === "header") props = { ...p, brandName: bio ? "The Bloom Store" : "Bright Future Academy", tagline: bio ? "Thoughtful finds, made for you" : "Learn with confidence" };
    if (section.type === "hero") props = { ...p, headline: bio ? "Small treasures. Everyday joy." : "Build your future, one lesson at a time.", subheadline: bio ? "Discover everyday jewellery and thoughtful gifts. Message us to order." : "Explore example courses, meet the teaching team and discover a learning path." };
    if (bio && section.type === "products" && Array.isArray(p.items)) {
      props = { ...p, title: "Shop the collection", subtitle: "Example products and prices", items: p.items.map((item,i) => ({ ...item, title: i % 2 === 0 ? "Gold pendant necklace" : "Aquamarine bracelet", description: i % 2 === 0 ? "A delicate everyday accessory." : "A colourful handmade accessory.", price: i % 2 === 0 ? "₹499" : "₹299", priceNote: "Sample price" })) };
    }
    if (!bio && section.type === "portfolio" && Array.isArray(p.items) && p.items.length === 0) {
      props = { ...p, subtitle: "Illustrative faculty section — not a real teacher profile.", items: [{ id: "sample_mentor_1", title: "Example mathematics mentor", description: "Introduce your teaching approach and qualifications here.", category: "Mathematics", assetId: "", altText: "Stock photograph of a teacher", url: "" }] };
    }
    if (section.type === "footer") props = { ...p, copyrightText: bio ? "© The Bloom Store · Sample website" : "© Bright Future Academy · Sample website" };
    return props === p ? section : { ...section, ...(showFaculty ? { enabled: true } : {}), props };
  });
  return buildSamplePreview(packageId, { ...document, sections }, assetUrls, true);
}
