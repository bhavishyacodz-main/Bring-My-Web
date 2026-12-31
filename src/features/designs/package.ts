import {validateStudioForms,type StudioForm} from "./forms";
import {paletteKeys,type ColorPalette} from "./palette";
import {isTopic,type Topic} from "./categories";
import { inspectLayout, missingLayoutField, safeDefaultImage, anchorTarget, type Block } from "./layout";
import { designFor, documentFor } from "../templates/instant/model";
import { birthdayThemes } from "../templates/instant/birthday-model";
import type { SiteDocument } from "../templates/template-types";

export const palettes = {
  ocean: ["#174acc", "#e4edff"],
  forest: ["#125c48", "#e0f5e8"],
  plum: ["#70245b", "#fae8f1"],
  amber: ["#834311", "#fff1d9"],
};
export type Question = {
  label: string;
  type: "text" | "email" | "select" | "date" | "number";
  required: boolean;
  choices?: string[];
};
export const layouts = [
  "modern-minimal",
  "executive-sidebar",
  "classic-serif",
  "tech-bold",
];
export type Entry = { title: string; meta: string; body: string };
export type Profile = {
  layout: string;
  accent: string;
  compact: boolean;
  sections: { title: string; entries: Entry[] }[];
};
export type Dish = {
  variants?: import("./menu-options").MenuOption[];
  addOns?: import("./menu-options").MenuOption[];
  id?: string;
  badge?: string;
  defaultImageUrl?: string;
  category: string;
  name: string;
  description: string;
  price: number;
  available: boolean;
};
export const menuLayouts = ["list", "grid", "compact"] as const;
export type MenuDesign = {
  layout: typeof menuLayouts[number];
  accent?: string;
  surface?: string;
  radius?: number;
  initialOpen?: boolean;
  categoryFilter?: boolean;
};
export type Menu = { table: boolean; delivery: boolean; items: Dish[]; design?: MenuDesign };
// Deterministic legacy conversion: preserve IDs across edits and never generate
// random IDs during server rendering. New entries receive IDs on user action.
export function withDishIds(menu: Menu): Menu {
  const used = new Set(menu.items.flatMap(item=>item.id ? [item.id] : []));
  return {...menu,items:menu.items.map((item,i)=>{
    if(item.id) return item;
    let n=i+1;
    while(used.has("dish-"+n)) n++;
    const id="dish-"+n;
    used.add(id);
    return {...item,id};
  })};
}
export type StudioPage = {slug:string;title:string;description?:string;layout:Block};
export type Package = {
  topic?: Topic;
  profile?: Profile;
  menu?: Menu;
  version: 1 | 2;
  layout?: Block;
  pages?: StudioPage[];
  colorPalettes?:ColorPalette[];
  paletteIndex?:number;
  slug: string;
  name: string;
  description: string;
  base:
    | "birthday-surprise"
    | "smart-registration"
    | "digital-invitation"
    | "interactive-resume"
    | "product-catalogue"
    | "marriage-biodata";
  labels: string[];
  content: string[];
  theme: string;
  questions?: Question[];
  forms?: StudioForm[];
  recipient?: string;
  notes?: { front: string; back: string }[];
  music?: boolean;
  cake?: boolean;
  intro?: boolean;
};
function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw Error(msg);
}
function record(x: unknown, keys: string[]) {
  check(
    x && typeof x === "object" && !Array.isArray(x),
    "Expected a JSON object",
  );
  for (const key of Object.keys(x))
    check(keys.includes(key), "Unsupported field: " + key);
}
function str(x: unknown, max: number, key: string, optional = false) {
  check(
    typeof x === "string" &&
      (optional || x.trim()) &&
      x.length <= max &&
      !/[<>\u0000-\u0008]/.test(x),
    key + " must be plain text, up to " + max + " characters",
  );
}
export function packageLayouts(spec:Package):{slug:string;title:string;layout:Block}[]{
  return spec.layout ? [{slug:"home",title:"Home",layout:spec.layout},...(spec.pages??[])] : [];
}
export function pageLayout(spec:Package,slug:string):Block|undefined{
  return slug==="home"?spec.layout:spec.pages?.find(page=>page.slug===slug)?.layout;
}
export function replacePageLayout(spec:Package,slug:string,layout:Block):Package{
  return slug==="home"?{...spec,layout}:{...spec,pages:spec.pages?.map(page=>page.slug===slug?{...page,layout}:page)};
}
export function missingPackageField(spec:Package){
  for(const page of packageLayouts(spec)){
    const issue=missingLayoutField(page.layout);
    if(issue)return page.slug==="home"?issue:page.title+": "+issue;
    if(!inspectLayout(page.layout).fields.some(field=>field.text?.trim())) return "Add page content to "+page.title+" before publishing.";
  }
  return "";
}
export function parsePackage(input: unknown): Package {
  const p = input as Package;
  const birthday = p?.base === "birthday-surprise",
    signup = p?.base === "smart-registration";
  const profile =
      p?.base === "interactive-resume" || p?.base === "marriage-biodata",
    menu = p?.base === "product-catalogue";
  if (p?.version === 2) {
    if (!p.layout || (!menu && !signup && p.base !== "digital-invitation"))
      throw Error(
        "Choose Registration, Invitation or Catalogue for custom layouts.",
      );
    if(p.colorPalettes!==undefined){
      check(Array.isArray(p.colorPalettes)&&p.colorPalettes.length>=5&&p.colorPalettes.length<=10,"Supply 5–10 complete colour palettes");
      const names=new Set<string>();
      for(const palette of p.colorPalettes){
        record(palette,["name","colors"]);str(palette.name,40,"Palette name");
        check(!names.has(palette.name.toLowerCase()),"Palette names must be unique");names.add(palette.name.toLowerCase());
        record(palette.colors,[...paletteKeys]);
        for(const key of paletteKeys)check(typeof palette.colors[key]==="string"&&/^#[0-9a-f]{6}$/i.test(palette.colors[key]),"Use a six-digit hex colour for "+key);
      }
    }
    check(p.paletteIndex===undefined || (!!p.colorPalettes && Number.isInteger(p.paletteIndex)&&p.paletteIndex>=0&&p.paletteIndex<p.colorPalettes.length),"Invalid selected palette");
    if(p.pages!==undefined){
      check(Array.isArray(p.pages)&&p.pages.length<=5,"Use up to five additional pages");
      const ids=new Set(["home"]);
      for(const page of p.pages){
        record(page,["slug","title","description","layout"]);
        check(typeof page.slug==="string" && /^[a-z][a-z0-9-]{0,39}$/.test(page.slug) && !ids.has(page.slug),"Use unique page slugs; home is reserved");
        ids.add(page.slug);
        str(page.title,80,"Page title");
        if(page.description!==undefined)str(page.description,200,"Page description",true);
      }
    }
    if(p.forms!==undefined) validateStudioForms(p.forms);
    const pages=packageLayouts(p);
    const pageIds=new Set(pages.map(page=>page.slug));
    const slots=new Set<string>();
    let menus=0, forms=0, covers=0, photos=0;
    const usedForms=new Set<string>();
    for(const page of pages){
      const info=inspectLayout(page.layout);
      check(menu || !info.links.some(l=>l.whatsappMessage!==undefined),"WhatsApp actions require the catalogue base.");
      for(const link of info.links)check(link.page===undefined||pageIds.has(link.page),"Unknown page destination: "+String(link.page));
      for(const photo of info.photos){
        check(!slots.has(photo.slot!),"Photo slot names must be unique across pages");
        slots.add(photo.slot!);
      }
      photos+=info.photos.length;
      forms+=info.forms;
      covers+=info.covers;
      for(const slot of info.formSlots){
        if(slot.tag==="menu"){menus++;continue;}
        if(p.forms){
          check(slot.tag==="registration"&&!!slot.formId&&p.forms.some(f=>f.id===slot.formId)&&!usedForms.has(slot.formId),"Each named form must be placed once using a registration slot with its formId.");
          usedForms.add(slot.formId!);
        }else{
          check(slot.formId===undefined&&((signup&&slot.tag==="registration")||(p.base==="digital-invitation"&&slot.tag==="rsvp")),"Form does not match this design.");
        }
      }
    }
    check(covers<=1 && photos<=8,"Use one cover and up to eight named photos across the website.");
    if(p.forms) check(usedForms.size===p.forms.length&&forms===p.forms.length+menus,"Place each configured form once.");
    else check(forms<=1,"Use one native form/menu, or configure named forms.");
    check(menus===(menu?1:0),"Menu slot requires the catalogue base.");
  }
  record(input, [
    ...(p?.version === 2 ? ["layout","pages","colorPalettes","paletteIndex","forms"] : []),
    ...(profile ? ["profile"] : menu ? ["menu"] : []),
    "topic",
    "version",
    "slug",
    "name",
    "description",
    "base",
    "labels",
    "content",
    "theme",
    ...(birthday
      ? ["recipient", "notes", "music", "cake", "intro"]
      : signup
        ? ["questions"]
        : []),
  ]);
  check(
    (p.version === 1 || p.version === 2) &&
      (birthday ||
        signup ||
        profile ||
        menu ||
        p.base === "digital-invitation"),
    "Use a supported design type",
  );
  check(
    typeof p.slug === "string" && /^[a-z][a-z0-9-]{2,47}$/.test(p.slug),
    "Slug needs 3–48 lowercase letters, numbers or hyphens, starting with a letter",
  );
  check(p.topic===undefined||isTopic(p.topic),"Choose a valid gallery category");
  str(p.name, 60, "Name");
  str(p.description, 200, "Description");
  check(
    Array.isArray(p.labels) &&
      Array.isArray(p.content) &&
      p.labels.length === 5 &&
      p.content.length === 5,
    "Supply exactly five labels and five content values",
  );
  p.labels.forEach((l) => str(l, 45, "Label"));
  p.content.forEach((v, i) =>
    str(
      v,
      [120, 180, 1600, 1600, 1600][i],
      "Content " + (i + 1),
      i !== 0 && i !== 2,
    ),
  );
  check(
    typeof p.theme === "string" &&
      (birthday
        ? ([...birthdayThemes] as string[])
        : Object.keys(palettes)
      ).includes(p.theme),
    "Unknown theme for this base",
  );
  if (birthday) {
    str(p.recipient, 100, "Recipient");
    for (const b of [p.intro, p.cake, p.music])
      check(
        b === undefined || typeof b === "boolean",
        "Use true or false for switches",
      );
    check(
      p.notes === undefined || (Array.isArray(p.notes) && p.notes.length <= 6),
      "Use up to six notes",
    );
    p.notes?.forEach((n) => {
      record(n, ["front", "back"]);
      str(n.front, 100, "Note front");
      str(n.back, 500, "Note back");
    });
  }
  if (signup && (!p.forms || p.questions !== undefined)) {
    check(
      Array.isArray(p.questions) && p.questions.length <= 5,
      "Supply questions as a list of up to five items",
    );
    const seen = new Set<string>();
    for (const q of p.questions) {
      record(
        q,
        q?.type === "select"
          ? ["type", "required", "label", "choices"]
          : ["type", "required", "label"],
      );
      str(q.label, 36, "Question");
      check(
        !seen.has(q.label.trim().toLowerCase()),
        "Duplicate question: " + q.label,
      );
      seen.add(q.label.trim().toLowerCase());
      check(
        ["text", "email", "select", "date", "number"].includes(q.type) &&
          typeof q.required === "boolean",
        "Invalid question type or required flag",
      );
      if (q.type === "select") {
        check(
          Array.isArray(q.choices) &&
            q.choices.length >= 2 &&
            q.choices.length <= 12,
          "Select needs 2–12 choices",
        );
        q.choices.forEach((c) => str(c, 50, "Choice"));
      }
    }
  }
  if (profile) {
    const a = p.profile;
    record(a, ["layout", "accent", "compact", "sections"]);
    check(
      a &&
        layouts.includes(a.layout) &&
        typeof a.accent === "string" &&
        /^#[a-fA-F0-9]{6}$/.test(a.accent) &&
        typeof a.compact === "boolean",
      "Invalid profile layout, hex accent or compact setting",
    );
    check(
      Array.isArray(a.sections) && a.sections.length <= 10,
      "Use up to 10 sections",
    );
    for (const section of a.sections) {
      record(section, ["title", "entries"]);
      str(section.title, 64, "Section", true);
      check(
        Array.isArray(section.entries) && section.entries.length <= 15,
        "Use up to 15 entries per section",
      );
      for (const entry of section.entries) {
        record(entry, ["title", "meta", "body"]);
        str(entry.title, 160, "Title", true);
        str(entry.meta, 240, "Details", true);
        str(entry.body, 1600, "Body", true);
      }
    }
  }
  if (menu) {
    const m = p.menu;
    record(m, ["table", "delivery", "items","design"]);
    if(m?.design !== undefined){
      const d=m.design;
      record(d,["layout","accent","surface","radius","initialOpen","categoryFilter"]);
      check(menuLayouts.includes(d.layout),"Choose list, grid or compact menu layout");
      for(const c of [d.accent,d.surface]) check(c===undefined || (typeof c==="string" && /^#[0-9a-f]{6}$/i.test(c)),"Use six-digit hex menu colours");
      check(d.radius===undefined || Number.isInteger(d.radius) && d.radius>=0 && d.radius<=32,"Menu radius must be 0–32");
      check(d.initialOpen===undefined || typeof d.initialOpen==="boolean","Invalid menu opening setting");
      check(d.categoryFilter===undefined || typeof d.categoryFilter==="boolean","Invalid category filter setting");
    }
    check(
      m &&
        typeof m.table === "boolean" &&
        typeof m.delivery === "boolean" &&
        (m.table || m.delivery),
      "Enable table or delivery",
    );
    check(
      Array.isArray(m.items) && m.items.length >= 1 && m.items.length <= 80,
      "Add 1–80 menu items",
    );
    const dishIds=new Set<string>();
    for (const item of m.items) {
      record(item, ["category", "name", "description", "price", "available","id","badge","defaultImageUrl","variants","addOns"]);
      if(item.id!==undefined){
        check(typeof item.id==="string" && /^[a-z][a-z0-9-]{0,39}$/.test(item.id) && !dishIds.has(item.id),"Use unique item IDs");
        dishIds.add(item.id);
      }
      if(item.defaultImageUrl!==undefined) check(safeDefaultImage(item.defaultImageUrl),"Default dish image must be a public HTTPS URL.");
      if(item.badge!==undefined)str(item.badge,32,"Item badge",true);
      for(const key of ["variants","addOns"] as const){
        const options=item[key];
        if(options===undefined)continue;
        check(Array.isArray(options)&&options.length<=8,"Use up to eight "+key+" per item.");
        const names=new Set<string>();
        for(const option of options){
          record(option,["name","price"]);
          str(option.name,48,"Option name");
          check(!names.has(option.name.trim().toLowerCase()),"Option names must be unique.");names.add(option.name.trim().toLowerCase());
          check(Number.isSafeInteger(option.price)&&option.price>=(key==="variants"?1:0)&&option.price<=100000,"Enter a valid whole-rupee option price.");
        }
      }

      str(item.category, 48, "Category", true);
      str(item.name, 80, "Item", true);
      str(item.description, 200, "Description", true);
      check(
        typeof item.available === "boolean" &&
          Number.isSafeInteger(item.price) &&
          item.price >= 0 &&
          item.price <= 100000,
        "Use whole rupees from 0 to 100000 and true/false availability",
      );
    }
  }
  return normalizePackageLinks(p);
}
// Canonical fragments match the existing JS and PostgreSQL document URL contract.
function normalizePackageLinks(p: Package): Package {
  if (!p.layout) return p;
  const normalize = (node: Block): Block => {
    const href = node.href?.startsWith("#") ? "#sec_" + anchorTarget(node.href) : node.href;
    const children = node.children?.map(normalize);
    if (href === node.href && (!children || children.every((child,i)=>child===node.children![i]))) return node;
    return {...node, ...(href!==undefined?{href}:{}), ...(children?{children}:{})};
  };
  const layout=normalize(p.layout);
  const pages=p.pages?.map(page=>{const next=normalize(page.layout);return next===page.layout?page:{...page,layout:next};});
  if(layout===p.layout && (!pages || pages.every((page,i)=>page===p.pages![i]))) return p;
  return {...p,layout,...(pages?{pages}:{})};
}
export function defaultImageCount(p: Package): number {
  const count = (node: Block): number => Number(!!node.defaultImageUrl) + (node.children ?? []).reduce((n, child)=>n+count(child),0);
  return packageLayouts(p).reduce((n,page)=>n+count(page.layout),0) + (p.menu?.items.filter(item=>item.defaultImageUrl).length??0);
}
export function seed(p: Package): SiteDocument {
  p=normalizePackageLinks(p);
  if(p.menu) p={...p,menu:withDishIds(p.menu)};
  const d = designFor(p.base)!;
  const doc = documentFor({ ...d, sample: p.content }, true);
  doc.metadata.studio = JSON.parse(
    JSON.stringify(
      p.profile || p.menu
        ? { ...p, content: ["Title", "", "Description", "", ""] }
        : p,
    ),
  );
  if (p.base === "birthday-surprise")
    Object.assign(doc.sections[0].props, {
      birthdayTheme: p.theme,
      birthdayRecipient: p.recipient,
      birthdayIntro: p.intro ?? true,
      birthdayCake: p.cake ?? true,
      birthdayMusic: p.music ?? false,
      birthdayNotes: (p.notes ?? []).map((n, i) => ({ ...n, id: "card-" + i })),
      birthdayMemories: [],
      birthdaySubtitle: "",
      birthdayMilestone: "",
    });
  return doc;
}
export function snapshot(doc: SiteDocument, slug: string) {
  try {
    const p = parsePackage(doc.metadata?.studio);
    return p.base === slug ? (p.menu ? {...p,menu:withDishIds(p.menu)} : p) : undefined;
  } catch {
    return undefined;
  }
}
