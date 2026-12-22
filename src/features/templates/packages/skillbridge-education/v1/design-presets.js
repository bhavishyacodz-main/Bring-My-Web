export const SKILL_PACKAGE="tpl_skillbridge_education_v1";
export const SKILL_PALETTES=Object.freeze({
 academy:{label:"Academy Blue",canvas:"#f7faff",surface:"#ffffff",soft:"#eaf1ff",accent:"#254db3",hover:"#1d3886",ink:"#172746",muted:"#485d78",border:"#d5e0f0"},
 sage:{label:"Sage Campus",canvas:"#f6faf7",surface:"#ffffff",soft:"#e6f2e9",accent:"#226044",hover:"#17452f",ink:"#193b2c",muted:"#4b6354",border:"#d3e4d9"},
 lavender:{label:"Lavender Learn",canvas:"#faf8ff",surface:"#ffffff",soft:"#eee8fc",accent:"#6247aa",hover:"#49337e",ink:"#33234f",muted:"#635575",border:"#e1d9f0"},
 sand:{label:"Warm Classroom",canvas:"#fdfaf4",surface:"#ffffff",soft:"#f4ebdb",accent:"#87512e",hover:"#64391c",ink:"#423025",muted:"#69584a",border:"#e7dbc9"},
 teal:{label:"Ocean Mentor",canvas:"#f5fbfc",surface:"#ffffff",soft:"#e2f1f3",accent:"#17617a",hover:"#10465b",ink:"#183e4b",muted:"#49636c",border:"#cfe4e9"},
 graphite:{label:"Graphite Study",canvas:"#f6f7f9",surface:"#ffffff",soft:"#e7ebf0",accent:"#35475f",hover:"#253448",ink:"#172334",muted:"#4b5b70",border:"#d6dde6"}
});
export const SKILL_STYLES=Object.freeze({
 academy:{label:"The Academy",layouts:{header:"solid-split",hero:"split-screen",trust_bar:"capability-strip",services:"image-led-grid",about:"asymmetric-story",portfolio:"bento-masonry",why_choose_us:"dark-cards",testimonials:"three-col-grid",pricing:"three-tier-cards",faq:"split-accordion",enquiry_form:"split-consultation",final_cta:"emerald-banner",footer:"multi-column"}},
 mentor:{label:"The Mentor",layouts:{header:"minimal-drawer",hero:"image-left",trust_bar:"editorial-proof",services:"horizontal-editorial",about:"founder-spotlight",portfolio:"case-study-deep",why_choose_us:"numbered-pillars",testimonials:"featured-spotlight",pricing:"scope-comparison-table",faq:"compact-accordion",enquiry_form:"centered-card",final_cta:"dark-editorial-card",footer:"minimal-editorial"}},
 campus:{label:"The Campus",layouts:{header:"transparent-float",hero:"visual-showcase",trust_bar:"workflow-cards",services:"featured-grid",about:"manifesto-metrics",portfolio:"horizontal-rail",why_choose_us:"featured-principle",testimonials:"horizontal-rail",pricing:"featured-retainer",faq:"two-col-grid",enquiry_form:"guided-form-card",final_cta:"split-cta",footer:"multi-column"}},
 editorial:{label:"The Editorial",layouts:{header:"cta-forward",hero:"centered-editorial",trust_bar:"editorial-proof",services:"image-led-grid",about:"asymmetric-story",portfolio:"minimal-grid",why_choose_us:"numbered-pillars",testimonials:"compact-wall",pricing:"scope-comparison-table",faq:"compact-accordion",enquiry_form:"compact-inline-bar",final_cta:"dark-editorial-card",footer:"minimal-editorial"}}
});
export const skillPalette=d=>Object.hasOwn(SKILL_PALETTES,d?.metadata?.theme?.preset)?d.metadata.theme.preset:"academy";
export function skillThemeVariables(d){const p=SKILL_PALETTES[skillPalette(d)];return {"--dimw-canvas":p.canvas,"--dimw-surface":p.surface,"--dimw-soft":p.soft,"--dimw-lavender":p.soft,"--dimw-primary":p.accent,"--dimw-primary-dark":p.hover,"--dimw-ink":p.ink,"--dimw-muted":p.muted,"--dimw-border":p.border};}
export function applySkillPalette(d,id){if(!Object.hasOwn(SKILL_PALETTES,id))throw Error("Unknown palette");return {...d,metadata:{...d.metadata,theme:{...d.metadata?.theme,preset:id,overrides:{}}}};}
export function applySkillStyle(d,id){if(!Object.hasOwn(SKILL_STYLES,id))throw Error("Unknown style");const layouts=SKILL_STYLES[id].layouts;return {...d,sections:d.sections.map(s=>layouts[s.type]?{...s,props:{...s.props,layoutVariant:layouts[s.type]}}:s)};}
export const currentSkillStyle = (document) => Object.keys(SKILL_STYLES).find((id) => {
 const sections = document.sections.filter((section) =>
  section.enabled !== false && Object.hasOwn(SKILL_STYLES[id].layouts, section.type)
 );
 return sections.length > 0 && sections.every((section) =>
  section.props.layoutVariant === SKILL_STYLES[id].layouts[section.type]
 );
}) || "";
export function skillCropRatio(d,type){if(type==="header")return 1;if(type==="hero")return ["centered-editorial","visual-showcase"].includes(d.sections.find(s=>s.type===type)?.props.layoutVariant)?16/9:4/3;if(type==="portfolio")return 4/3;return 4/3;}
