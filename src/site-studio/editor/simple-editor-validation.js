const SECTION_LABELS = {
  announcement: "Announcement",
  header: "Brand",
  hero: "Hero",
  about: "About",
  services: "Services",
  menu: "Menu",
  gallery: "Gallery",
  testimonials: "Reviews",
  contact_info: "Contact",
  enquiry_form: "Enquiry form",
  footer: "Footer"
};

const FIELD_LABELS = {
  brandName: "business name",
  logoAssetId: "logo image",
  logoAltText: "logo description",
  headline: "headline",
  subheadline: "short description",
  primaryCtaLabel: "button text",
  primaryCtaHref: "button link",
  body: "story",
  highlights: "highlights",
  items: "items",
  images: "gallery images",
  businessHours: "business hours",
  socialLinks: "social links",
  assetId: "image",
  imageAlt: "image description",
  altText: "image description",
  quote: "review",
  authorName: "customer name",
  author: "customer name",
  phone: "phone number",
  email: "email address",
  address: "address",
  addressLine: "address",
  successMessage: "success message",
  submitButtonLabel: "submit button text"
};

export function getSimpleEditorIssueMessage(issue, document) {
  const path = typeof issue?.path === "string" ? issue.path : "";
  const indexedSection = path.match(/^\$\.sections\[(\d+)\]/);
  const identifiedSection = path.match(/^\$\.sections\.([a-z0-9_-]+)(?:\.|$)/i);
  const section = indexedSection
    ? document?.sections?.[Number(indexedSection[1])]
    : identifiedSection
      ? document?.sections?.find((item) => item?.id === identifiedSection[1])
      : null;
  const sectionLabel = SECTION_LABELS[section?.type];
  const fieldMatch = path.match(/\.props\.([a-zA-Z0-9_]+)/);
  const fieldLabel = fieldMatch ? FIELD_LABELS[fieldMatch[1]] || fieldMatch[1].replace(/[A-Z]/g, (letter) => " " + letter.toLowerCase()).replace(/_/g, " ") : "";
  const itemMatch = path.match(/\[(\d+)\](?:\.|$)/g);
  const collectionIndex = itemMatch?.length > 1 ? Number(itemMatch[itemMatch.length - 1].match(/\[(\d+)\]/)?.[1]) : null;
  const location = [sectionLabel, fieldLabel, Number.isInteger(collectionIndex) ? "item " + (collectionIndex + 1) : ""].filter(Boolean).join(" — ");
  const message = typeof issue?.message === "string" && issue.message.trim()
    ? issue.message
    : "Please review this content.";
  if (location) return location + ": " + message;
  if (path.startsWith("$.sections")) return "Website content: " + message;
  return message;
}
