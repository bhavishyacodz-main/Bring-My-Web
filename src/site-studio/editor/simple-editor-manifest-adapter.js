const FORBIDDEN = new Set(["__proto__", "prototype", "constructor"]);

const CUSTOMER_FIELD_LABELS = {
  brandName: "Business name",
  tagline: "Short business tagline",
  logoAssetId: "Business logo",
  logoAltText: "Logo description",
  imageAssetId: "Photo",
  faviconAssetId: "Browser tab icon",
  navItems: "Website menu links",
  ctaLabel: "Customer action button",
  ctaHref: "Where the button takes visitors",
  showCta: "Show the top button",
  showTagline: "Show the gym tagline",
  navigationStyle: "Menu appearance",
  eyebrow: "Short label above the heading",
  headline: "Main heading",
  subheadline: "Introduce your gym",
  primaryCtaLabel: "Customer action button",
  primaryCtaHref: "Where the button takes visitors",
  secondaryCtaLabel: "Second button",
  secondaryCtaHref: "Where the second button takes visitors",
  heroImageAssetId: "Main website photo",
  heroImageAlt: "Photo description",
  layoutVariant: "Home page arrangement",
  proofTitle: "Training highlight heading",
  proofSubtitle: "Training highlight text",
  imageStyle: "Photo style",
  imagePosition: "Photo left or right",
  imageScale: "Photo size",
  imageAlignment: "Photo vertical position",
  headlineSize: "Heading size",
  headlineAlignment: "Heading alignment",
  backgroundLighting: "Background effect",
  secondaryCtaMode: "Second button action",
  videoUrl: "Video link",
  showEyebrow: "Show the short heading",
  showSocialProof: "Show customer feedback",
  reviewRating: "Review rating",
  reviewCount: "Number of reviews",
  avatarOneAssetId: "First customer photo",
  avatarTwoAssetId: "Second customer photo",
  avatarThreeAssetId: "Third customer photo",
  showServiceChips: "Show training services",
  mobileImagePosition: "Photo position on phones",
  serviceChipIds: "Training services to highlight",
  title: "Name or heading",
  description: "Description",
  label: "Short supporting label",
  assetId: "Photo",
  altText: "Photo description",
  priceOrMeta: "Price or extra details",
  price: "Price",
  priceNote: "Price period",
  addressLine: "Business address",
  phone: "Phone number",
  email: "Email address",
  whatsapp: "WhatsApp number",
  website: "Website link",
  businessHours: "Opening hours",
  noteTitle: "Contact message heading",
  noteBody: "Contact message",
  contactEyebrow: "Short contact heading",
  websiteLabel: "Website link text",
  openingHoursLabel: "Opening hours heading",
  whatsappLabel: "WhatsApp button text",
  enquiryTitle: "Enquiry form heading",
  planEnquiryPrefix: "Membership enquiry introduction",
  nameLabel: "Name field text",
  phoneLabel: "Phone field text",
  emailLabel: "Email field text",
  messageLabel: "Message field text",
  consentLabel: "Permission message",
  previewMessage: "Preview message",
  submitLabel: "Send button text",
  sendingLabel: "Sending message",
  successMessage: "Confirmation message",
  days: "Days",
  hours: "Opening times"
};
const CUSTOMER_OPTION_LABELS = {
  standard: "Standard",
  cutout: "Person without background",
  contain: "Show entire photo",
  cover: "Fill photo area",
  cinematic: "Dramatic background",
  subtle: "Soft background",
  none: "No background effect",
  split: "Text beside photo",
  centered: "Centered content",
  contained: "Contained photo",
  "image-left": "Photo on the left",
  "full-bleed": "Full-width photo",
  minimal: "Simple layout",
  banner: "Wide banner",
  floating: "Floating menu",
  left: "Left",
  right: "Right",
  center: "Center",
  top: "Top",
  bottom: "Bottom",
  compact: "Compact",
  bold: "Large and bold",
  contact: "Contact the gym",
  video: "Watch a video",
  whatsapp: "Open WhatsApp",
  hidden: "No second button",
  above: "Above the text",
  below: "Below the text",
  cards: "Photo and text cards",
  "icon-list": "Simple list",
  "image-cards": "Photo cards",
  numbered: "Numbered list",
  featured: "Featured service"
};
function customerFieldLabel(key, packageId, context = "") {
  if (key === "tagline") return packageId === "tpl_gym_membership_manager_v1" ? "Short gym tagline" : "Short business tagline";
  if (key === "logoAssetId") return packageId === "tpl_gym_membership_manager_v1" ? "Gym logo" : "Business logo";
  if (key === "addressLine") return packageId === "tpl_gym_membership_manager_v1" ? "Gym address" : "Business address";
  if (key === "brandName") {
    if (packageId === "tpl_gym_membership_manager_v1") return "Gym name";
    if (packageId === "tpl_skillbridge_education_v1") return "Academy name";
    return "Business name";
  }
  if (key === "title") {
    if (/membership/i.test(context)) return "Plan name";
    if (/service/i.test(context)) return "Training service name";
    if (/navigation/i.test(context)) return "Menu item text";
    return "Name or heading";
  }
  if (key === "subheadline") {
    if (packageId === "tpl_gym_membership_manager_v1") return "Introduce your gym";
    if (packageId === "tpl_skillbridge_education_v1") return "Introduce your academy";
    return "Introduce your business";
  }
  return CUSTOMER_FIELD_LABELS[key] || null;
}
function customerFriendlyLabel(value) {
  return String(value || "")
    .replace(/\bhero\b/gi, "Home page")
    .replace(/\bCTA\b/gi, "Customer action button")
    .replace(/\basset(?:\s*id)?\b/gi, "photo")
    .replace(/\bobject position\b/gi, "photo position")
    .replace(/\bcollection\b/gi, "list of items")
    .replace(/\bsection visibility\b/gi, "show or hide this part")
    .replace(/\bsection\b/gi, "website part")
    .replace(/\blayout\b/gi, "arrangement")
    .replace(/\bpublication\b/gi, "making your website live")
    .replace(/\bhref\b|\burl\b/gi, "link")
    .replace(/\s+/g, " ")
    .trim();
}
function customerOptions(options, fieldKey = "") {
  return Array.isArray(options) ? options.map(option => {
    if (typeof option === "string") {
      const contextualLabel = option === "standard" && fieldKey === "imageStyle" ? "Regular photo"
        : option === "standard" && fieldKey === "navigationStyle" ? "Standard menu"
        : CUSTOMER_OPTION_LABELS[option];
      return { value: option, label: contextualLabel || customerFriendlyLabel(humanize(option)) };
    }
    if (option && typeof option === "object" && typeof option.value === "string") {
      return { ...option, label: customerFriendlyLabel(option.label || (option.value === "standard" && fieldKey === "imageStyle" ? "Regular photo" : option.value === "standard" && fieldKey === "navigationStyle" ? "Standard menu" : CUSTOMER_OPTION_LABELS[option.value] || humanize(option.value))) };
    }
    return option;
  }) : options;
}

const humanize = (value = "") => String(value)
  .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
  .replace(/[_-]+/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

function readPath(value, path) {
  return String(path || "").replace(/^props\./, "").split(".").reduce((current, key) => current?.[key], value);
}

function controlForSchema(schema, key, declaredControl) {
  if (declaredControl === "theme-token") declaredControl = "color";
  if (declaredControl === "collection") return "collection";
  if (schema?.type === "array" && schema.items?.type === "object" && schema.items.properties?.id) return "collection";
  if (declaredControl && declaredControl !== "textarea") return declaredControl;
  if (schema?.type === "boolean") return "toggle";
  if (schema?.type === "number" || schema?.type === "integer") return "number";
  if (Array.isArray(schema?.enum)) return "select";
  if (/asset_?id$/i.test(key || "")) return "image-asset";
  if (/(url|href)$/i.test(key || "")) return "link";
  if (schema?.pattern === "^#[0-9a-fA-F]{6}$" || /backgroundcolor/i.test(key || "")) return "color";
  if (declaredControl === "textarea" || (Number.isInteger(schema?.maxLength) && schema.maxLength >= 240)) return "textarea";
  return declaredControl || "text";
}

function defaultForSchema(schema) {
  if (Object.prototype.hasOwnProperty.call(schema || {}, "default")) return schema.default;
  if (Array.isArray(schema?.enum)) return schema.enum[0] ?? "";
  if (schema?.type === "boolean") return false;
  if (schema?.type === "number" || schema?.type === "integer") return 0;
  if (schema?.type === "array") return [];
  return "";
}

function resolveFieldDefault(schema, defaultSection, defaultProps, path) {
  const savedValue = readPath(defaultSection?.props, path);
  if (savedValue !== undefined) return savedValue;
  const declaredValue = readPath(defaultProps, path);
  if (declaredValue !== undefined) return declaredValue;
  return defaultForSchema(schema);
}

function buildCollection(field, schema, defaultSection, packageId) {
  if (field.collection && Array.isArray(field.collection.itemFields)) return {
    ...field,
    collection: {
      ...field.collection,
      itemFields: field.collection.itemFields.map(item => {
        const key = String(item.path || item.id || "").split(".").pop();
        return {
          ...item,
          label: customerFieldLabel(key, packageId, field.collection.itemLabel || field.label) || customerFriendlyLabel(item.label || humanize(item.id || key)),
          ...(Array.isArray(item.options) ? { options: customerOptions(item.options, key) } : {})
        };
      })
    }
  };
  const itemSchema = schema?.items;
  const properties = itemSchema?.properties;
  if (itemSchema?.type !== "object" || !properties || typeof properties !== "object") return field;
  const idKey = Object.prototype.hasOwnProperty.call(properties, "id") ? "id" : null;
  if (!idKey || FORBIDDEN.has(idKey)) return field;

  const sample = readPath(defaultSection?.props, field.path);
  const sampleItem = Array.isArray(sample) ? sample[0] : null;
  const itemDefaults = {};
  for (const [key, propertySchema] of Object.entries(properties)) {
    if (key === idKey || FORBIDDEN.has(key)) continue;
    itemDefaults[key] = sampleItem && Object.prototype.hasOwnProperty.call(sampleItem, key)
      ? sampleItem[key]
      : defaultForSchema(propertySchema);
  }

  const itemFields = Object.entries(properties)
    .filter(([key]) => key !== idKey && !FORBIDDEN.has(key))
    .map(([key, propertySchema]) => ({
      id: key,
      path: key,
      label: customerFieldLabel(key, packageId, field.collection?.itemLabel || field.label) || customerFriendlyLabel(humanize(key)),
      control: controlForSchema(propertySchema, key),
      ...(Number.isInteger(propertySchema?.maxLength) ? { maxLength: propertySchema.maxLength } : {}),
      ...(Number.isFinite(propertySchema?.minimum) ? { min: propertySchema.minimum } : {}),
      ...(Number.isFinite(propertySchema?.maximum) ? { max: propertySchema.maximum } : {}),
      ...(Array.isArray(propertySchema?.enum) ? { options: customerOptions(propertySchema.enum, key) } : {})
    }));

  if (!itemFields.length) return field;
  const titleField = ["title", "name", "label", "caption", "question", "value"].find((key) => itemFields.some((item) => item.id === key));
  return {
    ...field,
    control: "collection",
    collection: {
      idKey,
      itemLabel: customerFriendlyLabel(humanize(field.label || field.id || "item")).replace(/s$/i, "") || "Item",
      titleField,
      minItems: Number.isInteger(schema.minItems) ? schema.minItems : 0,
      maxItems: Number.isInteger(schema.maxItems) && schema.maxItems > 0 ? schema.maxItems : 12,
      itemDefaults,
      itemFields
    }
  };
}

function createFieldDescriptor(key, schema, defaultSection, defaultProps, packageId) {
  if (!schema || typeof schema !== "object" || FORBIDDEN.has(key)) return null;
  if (schema.type === "object") return null;
  if (schema.type === "array" && !(schema.items?.type === "object" && schema.items.properties?.id)) return null;
  return {
    id: key,
    path: "props." + key,
    label: customerFieldLabel(key, packageId, field.label) || customerFriendlyLabel(humanize(key)),
    control: controlForSchema(schema, key),
    defaultValue: resolveFieldDefault(schema, defaultSection, defaultProps, "props." + key),
    ...(Number.isInteger(schema.maxLength) ? { maxLength: schema.maxLength } : {}),
    ...(Array.isArray(schema.enum) ? { options: customerOptions(schema.enum, key) } : {})
  };
}

/**
 * Creates the common Simple Editing descriptor view without mutating a frozen
 * package manifest. It fills descriptor gaps from the package schema and turns
 * object arrays with stable IDs into typed collections instead of JSON textareas.
 */
export function createUniversalSimpleEditingManifest(manifest, defaultDocument) {
  if (!manifest || !Array.isArray(manifest.sections)) {
    throw new TypeError("A template manifest with sections is required.");
  }
  const labels = new Map((manifest.showcase?.slides || []).map((slide) => [slide.sectionType, slide.label]));
  if (manifest.packageId === "tpl_gym_membership_manager_v1") {
    for (const [type, label] of Object.entries({
      header: "Gym name and logo",
      hero: "Home page",
      about: "About your gym",
      services: "Training services",
      products: "Membership plans",
      testimonials: "Member reviews",
      contact_info: "Contact information",
      footer: "Website footer"
    })) labels.set(type, label);
  }
  const sections = manifest.sections.map((section) => {
    const defaultSection = defaultDocument?.sections?.find((item) => item.type === section.type);
    const properties = section.propsSchema?.properties || {};
    const declaredFields = (section.editor || []).map((field) => {
      const path = String(field.path || "");
      const propertyPath = path.replace(/^props\./, "").split(".");
      const key = propertyPath[propertyPath.length - 1];
      const schema = propertyPath.reduce((current, part) => current?.properties?.[part], section.propsSchema);
      const normalized = {
        ...field,
        label: customerFieldLabel(key, manifest.id || manifest.packageId) || customerFriendlyLabel(field.label || humanize(field.id || key)),
        ...(key === "heroImageAssetId" ? { helpText: "Choose a photo of your gym, training space or team. You can adjust how it appears before applying it." } : {}),
        control: controlForSchema(schema, key, field.control),
        ...(schema ? { defaultValue: resolveFieldDefault(schema, defaultSection, section.defaultProps, field.path) } : {}),
        ...(Number.isInteger(schema?.maxLength) ? { maxLength: schema.maxLength } : {}),
        ...(Array.isArray(schema?.enum) ? { options: customerOptions(schema.enum, key) } : {})
      };
      if (normalized.control === "collection") return buildCollection(normalized, schema, defaultSection, manifest.id || manifest.packageId);
      return normalized;
    });
    const declaredPaths = new Set(declaredFields.map((field) => field.path));
    const generatedFields = Object.entries(properties)
      .filter(([key]) => !declaredPaths.has("props." + key))
      .map(([key, schema]) => createFieldDescriptor(key, schema, defaultSection, section.defaultProps, manifest.id || manifest.packageId))
      .filter(Boolean)
      .map((field) => field.control === "collection" ? buildCollection(field, properties[field.id], defaultSection, manifest.id || manifest.packageId) : field);
    return { ...section, editor: [...declaredFields, ...generatedFields] };
  });
  const prior = manifest.simpleEditing || {};
  return {
    ...manifest,
    simpleEditing: {
      ...prior,
      extensions: [],
      contractVersion: 1,
      capabilities: {
        sectionOrdering: true,
        sectionVisibility: true,
        ...(prior.capabilities || {})
      },
      sections: sections.filter((section) => !section.stackModeOnly).map((section) => ({
        sectionType: section.type,
        label: customerFriendlyLabel(labels.get(section.type) || humanize(section.type))
      }))
    },
    sections: sections.filter((section) => !section.stackModeOnly)
  };
}
