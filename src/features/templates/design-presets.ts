export const BIO_PALETTES = {
  rose: { label: "Rose Boutique", canvas: "#FFF8F4", surface: "#FFFFFF", ink: "#35252A", muted: "#705E62", accent: "#854C52", onAccent: "#FFFFFF", soft: "#F4DED5", border: "#E9D9D3" },
  lavender: { label: "Lavender Dream", canvas: "#F7F5FF", surface: "#FFFFFF", ink: "#302750", muted: "#60567C", accent: "#6450A8", onAccent: "#FFFFFF", soft: "#E5DFFF", border: "#DAD2EB" },
  luxury: { label: "Royal Luxury", canvas: "#141414", surface: "#242424", ink: "#F7F1E3", muted: "#D2C6B1", accent: "#D2AE73", onAccent: "#181818", soft: "#34302A", border: "#574A38" },
  emerald: { label: "Emerald Elegance", canvas: "#EFF5EF", surface: "#FFFFFF", ink: "#17372D", muted: "#4A675A", accent: "#17654B", onAccent: "#FFFFFF", soft: "#DCEDE1", border: "#C9DDCF" },
  warm: { label: "Warm Minimal", canvas: "#FAF7F2", surface: "#FFFFFF", ink: "#392F29", muted: "#69584B", accent: "#785034", onAccent: "#FFFFFF", soft: "#E8DBCA", border: "#DCD0C2" },
  midnight: { label: "Midnight Blue", canvas: "#0F172A", surface: "#1E293B", ink: "#F1F5F9", muted: "#C2CDE0", accent: "#92B5F6", onAccent: "#14213A", soft: "#263650", border: "#455673" },
  peach: { label: "Peach Studio", canvas: "#FFF3EB", surface: "#FFFFFF", ink: "#432B25", muted: "#78534B", accent: "#98402D", onAccent: "#FFFFFF", soft: "#FFD6C4", border: "#E6C6BA" },
  mono: { label: "Monochrome", canvas: "#F5F5F5", surface: "#FFFFFF", ink: "#111111", muted: "#525252", accent: "#222222", onAccent: "#FFFFFF", soft: "#E5E5E5", border: "#D4D4D4" },
  ocean: { label: "Ocean Calm", canvas: "#F0F8FA", surface: "#FFFFFF", ink: "#143747", muted: "#496773", accent: "#176582", onAccent: "#FFFFFF", soft: "#D6EBF2", border: "#C9DEE5" },
  berry: { label: "Berry Luxe", canvas: "#FCF1F7", surface: "#FFFFFF", ink: "#4B233B", muted: "#79576C", accent: "#8B3567", onAccent: "#FFFFFF", soft: "#F3DCE9", border: "#E7CBDD" },
  sage: { label: "Sage Atelier", canvas: "#F3F5EB", surface: "#FFFFFF", ink: "#303A2C", muted: "#5C6853", accent: "#4F673C", onAccent: "#FFFFFF", soft: "#E1E9D5", border: "#D2DBC7" },
  cobalt: { label: "Cobalt Pop", canvas: "#EEF2FF", surface: "#FFFFFF", ink: "#1C2A59", muted: "#52608B", accent: "#314BB3", onAccent: "#FFFFFF", soft: "#DCE4FF", border: "#C9D2F4" }
} as const;

export const BIO_STYLES = {
  minimal: { label: "The Minimalist", palette: "warm", header: "centered", products: "list", font: "editorial", button: "soft" },
  bento: { label: "The Bento", palette: "lavender", header: "compact", products: "bento", font: "modern", button: "rounded" },
  dark: { label: "The Signature", palette: "luxury", header: "hero", products: "grid", font: "editorial", button: "outline" },
  boutique: { label: "The Showcase", palette: "rose", header: "centered", products: "grid", font: "modern", button: "pill" },
  editorial: { label: "The Editorial", palette: "mono", header: "left", products: "featured", font: "editorial", button: "square" },
  creator: { label: "The Creator", palette: "cobalt", header: "hero", products: "wide", font: "bold", button: "pill" }
} as const;

export const SKILL_PALETTES = {
  academy: { label: "Academy Blue", canvas: "#f7faff", surface: "#ffffff", soft: "#eaf1ff", accent: "#254db3", hover: "#1d3886", ink: "#172746", muted: "#485d78", border: "#d5e0f0" },
  sage: { label: "Sage Campus", canvas: "#f6faf7", surface: "#ffffff", soft: "#e6f2e9", accent: "#226044", hover: "#17452f", ink: "#193b2c", muted: "#4b6354", border: "#d3e4d9" },
  lavender: { label: "Lavender Learn", canvas: "#faf8ff", surface: "#ffffff", soft: "#eee8fc", accent: "#6247aa", hover: "#49337e", ink: "#33234f", muted: "#635575", border: "#e1d9f0" },
  sand: { label: "Warm Classroom", canvas: "#fdfaf4", surface: "#ffffff", soft: "#f4ebdb", accent: "#87512e", hover: "#64391c", ink: "#423025", muted: "#69584a", border: "#e7dbc9" },
  teal: { label: "Ocean Mentor", canvas: "#f5fbfc", surface: "#ffffff", soft: "#e2f1f3", accent: "#17617a", hover: "#10465b", ink: "#183e4b", muted: "#49636c", border: "#cfe4e9" },
  graphite: { label: "Graphite Study", canvas: "#f6f7f9", surface: "#ffffff", soft: "#e7ebf0", accent: "#35475f", hover: "#253448", ink: "#172334", muted: "#4b5b70", border: "#d6dde6" }
} as const;

export const SKILL_STYLES = {
  academy: { label: "The Academy", layouts: { header: "solid-split", hero: "split-screen", trust_bar: "capability-strip", services: "three-col-cards", about: "asymmetric-story", pricing: "three-tier-cards", faq: "split-accordion", enquiry_form: "split-consultation", footer: "multi-column" } },
  mentor: { label: "The Mentor", layouts: { header: "minimal-drawer", hero: "image-left", trust_bar: "editorial-proof", services: "horizontal-editorial", about: "founder-spotlight", pricing: "scope-comparison-table", faq: "compact-accordion", enquiry_form: "centered-card", footer: "minimal-editorial" } },
  campus: { label: "The Campus", layouts: { header: "transparent-float", hero: "visual-showcase", trust_bar: "workflow-cards", services: "featured-grid", about: "manifesto-metrics", pricing: "featured-retainer", faq: "two-col-grid", enquiry_form: "guided-form-card", footer: "multi-column" } },
  editorial: { label: "The Editorial", layouts: { header: "cta-forward", hero: "centered-editorial", trust_bar: "editorial-proof", services: "image-led-grid", about: "asymmetric-story", pricing: "scope-comparison-table", faq: "compact-accordion", enquiry_form: "compact-inline-bar", footer: "minimal-editorial" } }
} as const;
