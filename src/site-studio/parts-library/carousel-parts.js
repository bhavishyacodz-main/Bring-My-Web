/**
 * Registered, data-only carousel part catalogue for Site Studio.
 *
 * These definitions are metadata and safe starter documents, not HTML.
 * Renderers and editor controls must resolve through the native package registry.
 */

export const CAROUSEL_PARTS = Object.freeze([
  {
    id: "image-carousel",
    variant: "image",
    name: "Image Carousel",
    category: "Gallery",
    description: "A swipeable image gallery with captions and optional links.",
    previewKey: "carousel-image",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { title: "Add an image caption", description: "", imageAssetId: "", imageAlt: "Gallery image", href: "", buttonLabel: "" }
  },
  {
    id: "hero-slider",
    variant: "hero",
    name: "Hero Slider",
    category: "Hero",
    description: "Large visual banners with a heading, description and action button.",
    previewKey: "carousel-hero",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { eyebrow: "WELCOME", title: "A headline that introduces your business", description: "Explain what makes your business worth choosing.", imageAssetId: "", imageAlt: "Hero banner image", href: "#sec_contact_info", buttonLabel: "Get in touch" }
  },
  {
    id: "product-carousel",
    variant: "product",
    name: "Product Carousel",
    category: "Products",
    description: "Product cards with photos, names, prices and safe links.",
    previewKey: "carousel-product",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { title: "Featured product", description: "Add a short product description.", imageAssetId: "", imageAlt: "Product image", price: "Price on request", href: "#sec_contact_info", buttonLabel: "Enquire" }
  },
  {
    id: "service-carousel",
    variant: "service",
    name: "Service Carousel",
    category: "Services",
    description: "Horizontal service cards for the work your business offers.",
    previewKey: "carousel-service",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { title: "Your service", description: "Describe the service and its customer benefit.", imageAssetId: "", imageAlt: "Service image", href: "#sec_contact_info", buttonLabel: "Learn more" }
  },
  {
    id: "testimonial-carousel",
    variant: "testimonial",
    name: "Testimonial Carousel",
    category: "Testimonials",
    description: "Customer quotes with author names and optional roles.",
    previewKey: "carousel-testimonial",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { title: "Customer review", quote: "Share a genuine customer review here.", authorName: "Customer name", authorRole: "Customer", imageAssetId: "", imageAlt: "Customer portrait" }
  },
  {
    id: "portfolio-carousel",
    variant: "portfolio",
    name: "Portfolio Carousel",
    category: "Portfolio",
    description: "Showcase projects, completed work and creative case studies.",
    previewKey: "carousel-portfolio",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { title: "Featured project", description: "Describe the project and its result.", eyebrow: "SELECTED WORK", imageAssetId: "", imageAlt: "Project image", href: "", buttonLabel: "View project" }
  },
  {
    id: "logo-carousel",
    variant: "logo",
    name: "Logo Carousel",
    category: "Features",
    description: "Display client, partner and certification logos in a tidy strip.",
    previewKey: "carousel-logo",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { title: "Partner name", imageAssetId: "", imageAlt: "Partner logo", href: "" }
  },
  {
    id: "team-carousel",
    variant: "team",
    name: "Team Carousel",
    category: "Team",
    description: "Introduce team members with portraits, names and roles.",
    previewKey: "carousel-team",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { title: "Team member", description: "Add a short introduction.", eyebrow: "OUR TEAM", authorRole: "Team role", imageAssetId: "", imageAlt: "Team member portrait", href: "" }
  },
  {
    id: "card-carousel",
    variant: "card",
    name: "Custom Card Carousel",
    category: "Features",
    description: "Flexible cards for announcements, highlights or reusable content.",
    previewKey: "carousel-card",
    compatiblePackages: ["tpl_dimw_universal_business_v1"],
    slideDefaults: { title: "Card title", description: "Add a short description.", imageAssetId: "", imageAlt: "Card image", href: "", buttonLabel: "Learn more" }
  }
]);

export const CAROUSEL_DESIGN_PRESETS = Object.freeze([
  { id: "minimal", name: "Minimal", description: "Quiet borders, generous whitespace and simple controls.", tokens: { cardStyle: "plain", radius: "medium", shadow: "none", density: "comfortable" } },
  { id: "modern", name: "Modern", description: "Balanced cards, soft surfaces and clear visual hierarchy.", tokens: { cardStyle: "surface", radius: "large", shadow: "soft", density: "comfortable" } },
  { id: "elegant", name: "Elegant", description: "Editorial typography, refined spacing and subtle framing.", tokens: { cardStyle: "editorial", radius: "medium", shadow: "subtle", density: "comfortable" } },
  { id: "editorial", name: "Editorial", description: "Image-led layouts with strong titles and asymmetric rhythm.", tokens: { cardStyle: "editorial", radius: "small", shadow: "none", density: "spacious" } },
  { id: "creative", name: "Creative", description: "Expressive cards with layered visual emphasis.", tokens: { cardStyle: "creative", radius: "large", shadow: "soft", density: "spacious" } },
  { id: "full-width", name: "Full-width", description: "Wide slides designed to use the available canvas.", tokens: { cardStyle: "wide", radius: "none", shadow: "none", density: "spacious" } },
  { id: "compact-cards", name: "Compact cards", description: "Smaller cards that show more items at once.", tokens: { cardStyle: "compact", radius: "medium", shadow: "subtle", density: "compact" } }
]);

const partById = new Map(CAROUSEL_PARTS.map((part) => [part.id, part]));
const presetById = new Map(CAROUSEL_DESIGN_PRESETS.map((preset) => [preset.id, preset]));

export function listCompatibleCarouselParts(packageId) {
  return CAROUSEL_PARTS.filter((part) => part.compatiblePackages.includes(packageId));
}

export function createCarouselSection({ id, partId, presetId = "modern", title } = {}) {
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{3,80}$/.test(id)) {
    throw new TypeError("A safe, stable section ID is required.");
  }
  const part = partById.get(partId);
  const preset = presetById.get(presetId);
  if (!part) throw new TypeError("Choose a registered carousel part.");
  if (!preset) throw new TypeError("Choose a registered carousel design preset.");
  const slides = [0, 1, 2].map((index) => ({
    id: id + "_slide_" + (index + 1),
    ...part.slideDefaults
  }));
  return {
    id,
    type: "carousel",
    enabled: true,
    props: {
      variant: part.variant,
      preset: preset.id,
      title: title || part.name,
      subtitle: "",
      slides,
      settings: {
        visibleDesktop: part.variant === "hero" ? 1 : part.variant === "logo" ? 4 : 3,
        visibleTablet: part.variant === "hero" ? 1 : 2,
        visibleMobile: 1,
        spacing: "comfortable",
        autoplay: false,
        autoplaySpeed: 5000,
        arrows: true,
        dots: true,
        transition: "slide",
        aspectRatio: "landscape",
        imageFit: "cover"
      }
    }
  };
}

/**
 * Preset changes are deliberately presentation-only: retain every slide and
 * all user-authored slide fields when changing a design.
 */
export function applyCarouselDesignPreset(section, presetId) {
  const preset = presetById.get(presetId);
  if (!preset) throw new TypeError("Choose a registered carousel design preset.");
  if (!section || section.type !== "carousel" || !section.props) {
    throw new TypeError("A registered carousel section is required.");
  }
  return {
    ...section,
    props: {
      ...section.props,
      preset: preset.id,
      settings: { ...section.props.settings }
    }
  };
}


/**
 * Change a registered carousel's content type without discarding customer data.
 * New fields receive the selected part's defaults; existing values and IDs win.
 */
export function applyCarouselContentType(section, partId) {
  const part = partById.get(partId);
  if (!part) throw new TypeError("Choose a registered carousel part.");
  if (!section || section.type !== "carousel" || !section.props) {
    throw new TypeError("A registered carousel section is required.");
  }
  return {
    ...section,
    props: {
      ...section.props,
      variant: part.variant,
      title: section.props.title || part.name,
      slides: (Array.isArray(section.props.slides) ? section.props.slides : []).map((slide) => ({
        ...part.slideDefaults,
        ...slide,
        id: slide.id
      }))
    }
  };
}
