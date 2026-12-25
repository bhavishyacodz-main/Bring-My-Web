export const BIO_DEFAULT_PALETTE="rose";
export const BIO_PALETTES = Object.freeze({
  "rose": {
    "label": "Rose Boutique",
    "canvas": "#FFF8F4",
    "surface": "#FFFFFF",
    "ink": "#35252A",
    "muted": "#705E62",
    "accent": "#854C52",
    "onAccent": "#FFFFFF",
    "soft": "#F4DED5",
    "border": "#E9D9D3"
  },
  "lavender": {
    "label": "Lavender Dream",
    "canvas": "#F7F5FF",
    "surface": "#FFFFFF",
    "ink": "#302750",
    "muted": "#60567C",
    "accent": "#6450A8",
    "onAccent": "#FFFFFF",
    "soft": "#E5DFFF",
    "border": "#DAD2EB"
  },
  "luxury": {
    "label": "Royal Luxury",
    "canvas": "#141414",
    "surface": "#242424",
    "ink": "#F7F1E3",
    "muted": "#D2C6B1",
    "accent": "#D2AE73",
    "onAccent": "#181818",
    "soft": "#34302A",
    "border": "#574A38"
  },
  "emerald": {
    "label": "Emerald Elegance",
    "canvas": "#EFF5EF",
    "surface": "#FFFFFF",
    "ink": "#17372D",
    "muted": "#4A675A",
    "accent": "#17654B",
    "onAccent": "#FFFFFF",
    "soft": "#DCEDE1",
    "border": "#C9DDCF"
  },
  "warm": {
    "label": "Warm Minimal",
    "canvas": "#FAF7F2",
    "surface": "#FFFFFF",
    "ink": "#392F29",
    "muted": "#69584B",
    "accent": "#785034",
    "onAccent": "#FFFFFF",
    "soft": "#E8DBCA",
    "border": "#DCD0C2"
  },
  "midnight": {
    "label": "Midnight Blue",
    "canvas": "#0F172A",
    "surface": "#1E293B",
    "ink": "#F1F5F9",
    "muted": "#C2CDE0",
    "accent": "#92B5F6",
    "onAccent": "#14213A",
    "soft": "#263650",
    "border": "#455673"
  },
  "peach": {
    "label": "Peach Studio",
    "canvas": "#FFF3EB",
    "surface": "#FFFFFF",
    "ink": "#432B25",
    "muted": "#78534B",
    "accent": "#98402D",
    "onAccent": "#FFFFFF",
    "soft": "#FFD6C4",
    "border": "#E6C6BA"
  },
  "mono": {
    "label": "Monochrome",
    "canvas": "#F5F5F5",
    "surface": "#FFFFFF",
    "ink": "#111111",
    "muted": "#525252",
    "accent": "#222222",
    "onAccent": "#FFFFFF",
    "soft": "#E5E5E5",
    "border": "#D4D4D4"
  },
  "ocean": {
    "label": "Ocean Calm",
    "canvas": "#F0F8FA",
    "surface": "#FFFFFF",
    "ink": "#143747",
    "muted": "#496773",
    "accent": "#176582",
    "onAccent": "#FFFFFF",
    "soft": "#D6EBF2",
    "border": "#C9DEE5"
  },
  "berry": {
    "label": "Berry Luxe",
    "canvas": "#FCF1F7",
    "surface": "#FFFFFF",
    "ink": "#4B233B",
    "muted": "#79576C",
    "accent": "#8B3567",
    "onAccent": "#FFFFFF",
    "soft": "#F3DCE9",
    "border": "#E7CBDD"
  },
  "sage": {
    "label": "Sage Atelier",
    "canvas": "#F3F5EB",
    "surface": "#FFFFFF",
    "ink": "#303A2C",
    "muted": "#5C6853",
    "accent": "#4F673C",
    "onAccent": "#FFFFFF",
    "soft": "#E1E9D5",
    "border": "#D2DBC7"
  },
  "cobalt": {
    "label": "Cobalt Pop",
    "canvas": "#EEF2FF",
    "surface": "#FFFFFF",
    "ink": "#1C2A59",
    "muted": "#52608B",
    "accent": "#314BB3",
    "onAccent": "#FFFFFF",
    "soft": "#DCE4FF",
    "border": "#C9D2F4"
  }
});
export const BIO_STYLES = Object.freeze({
  "minimal": {
    "label": "The Minimalist",
    "palette": "warm",
    "header": "centered",
    "products": "list",
    "font": "editorial",
    "button": "soft"
  },
  "bento": {
    "label": "The Bento",
    "palette": "lavender",
    "header": "compact",
    "products": "bento",
    "font": "modern",
    "button": "rounded"
  },
  "dark": {
    "label": "The Signature",
    "palette": "luxury",
    "header": "hero",
    "products": "grid",
    "font": "editorial",
    "button": "outline"
  },
  "boutique": {
    "label": "The Showcase",
    "palette": "rose",
    "header": "centered",
    "products": "grid",
    "font": "modern",
    "button": "pill"
  },
  "editorial": {
    "label": "The Editorial",
    "palette": "mono",
    "header": "left",
    "products": "featured",
    "font": "editorial",
    "button": "square"
  },
  "creator": {
    "label": "The Creator",
    "palette": "cobalt",
    "header": "hero",
    "products": "wide",
    "font": "bold",
    "button": "pill"
  }
});
export const BIO_HEADERS = Object.freeze(["centered","compact","hero","left","card"]);
export const BIO_PRODUCTS = Object.freeze(["grid","list","bento","featured","wide","compact"]);
export const BIO_FONTS = Object.freeze(["modern","editorial","bold","classic"]);
export const BIO_BUTTONS = Object.freeze(["soft","rounded","outline","pill","square"]);
export const BIO_CONTACTS=Object.freeze(["centered","card","left","panel"]);
export const BIO_FOOTERS=Object.freeze(["centered","compact","card","split"]);
export const BIO_SECTION_LAYOUTS=Object.freeze({hero:Object.freeze(["split","centered","contained","image-left","full-bleed","minimal","banner"]),about:Object.freeze(["split","image-first","centered","card","wide","minimal"]),services:Object.freeze(["cards","icon-list","image-cards","numbered","featured","minimal"])});
const base = {palette:"rose",header:"centered",products:"grid",font:"modern",button:"soft",contact:"centered",footer:"centered"};
const own=(o,k)=>typeof k==="string"&&Object.hasOwn(o,k);
export function resolveBioDesign(document){
 const design=document?.metadata?.bioDesign||{};
 const theme=document?.metadata?.theme?.preset;
 return {palette:own(BIO_PALETTES,theme)?theme:base.palette,header:BIO_HEADERS.includes(design.header)?design.header:base.header,products:BIO_PRODUCTS.includes(design.products)?design.products:base.products,font:BIO_FONTS.includes(design.font)?design.font:base.font,button:BIO_BUTTONS.includes(design.button)?design.button:base.button,contact:BIO_CONTACTS.includes(design.contact)?design.contact:base.contact,footer:BIO_FOOTERS.includes(design.footer)?design.footer:base.footer};
}
export function applyBioDesign(document,changes){
 const next={...resolveBioDesign(document),...changes};
 if(!own(BIO_PALETTES,next.palette)||!BIO_HEADERS.includes(next.header)||!BIO_PRODUCTS.includes(next.products)||!BIO_FONTS.includes(next.font)||!BIO_BUTTONS.includes(next.button)||!BIO_CONTACTS.includes(next.contact)||!BIO_FOOTERS.includes(next.footer))throw new Error("Unknown BioStudio design choice");
 const {palette,...bioDesign}=next;
 return {...document,metadata:{...document.metadata,bioDesign,theme:{...document.metadata?.theme,preset:palette,overrides:{...(document.metadata?.theme?.overrides||{})}}}};
}
export function resetBioPalette(document){const updated=applyBioDesign(document,{palette:BIO_DEFAULT_PALETTE});return {...updated,metadata:{...updated.metadata,theme:{...updated.metadata?.theme,overrides:{}}}};}
export function applyBioStyle(document,id){
 if(!own(BIO_STYLES,id))throw new Error("Unknown BioStudio style");
 const design={...BIO_STYLES[id]};delete design.label;delete design.palette;return applyBioDesign(document,design);
}
export function bioThemeVariables(palette){
 const p=own(BIO_PALETTES,palette)?BIO_PALETTES[palette]:BIO_PALETTES.rose;
 return Object.fromEntries(Object.entries(p).filter(([key])=>key!=="label").map(([key,value])=>["--bio-"+key,value]));
}

export function applyBioSectionLayout(document,type,layout){
 if(!Object.hasOwn(BIO_SECTION_LAYOUTS,type)||!BIO_SECTION_LAYOUTS[type].includes(layout))throw new Error("Unknown BioStudio section layout");
 if(document.sections.filter(s=>s.type===type).length!==1)throw new Error("Section unavailable");
 return {...document,sections:document.sections.map(s=>s.type===type?{...s,props:{...s.props,layoutVariant:layout}}:s)};
}
