import { safeDefaultImage } from "./image-map";
export { safeDefaultImage } from "./image-map";
import { resolveFields, validateMapping } from "./field-map";
import { isSafeCustomerUrl } from "../templates/customer-url";
import {
  MAX_LAYOUT_NODES,
  MAX_LAYOUT_DEPTH,
  MAX_LAYOUT_FIELDS,
} from "./limits";
import { validateAnimation, type Animation } from "./sdk-motion";
export type Block = {
  fieldId?: string;
  bind?: string;
  maxLength?: number;
  tag: string;
  style?: Record<string, string>;
  label?: string;
  group?: string;
  editable?: boolean;
  required?: boolean;
  animation?: Animation;
  motion?: "fade" | "rise";
  hover?: "lift" | "zoom" | "fade";
  reveal?: "fade" | "rise";
  presentation?: "grid" | "carousel";
  responsive?: { maxWidth: number; style: Record<string, string> }[];
  anchor?: string;
  href?: string;
  page?: string;
  whatsappMessage?: string;
  slot?: string;
  photoRef?: string;
  formId?: string;
  icon?: string;
  defaultImageUrl?: string;
  text?: string;
  children?: Block[];
};
import { validateStory } from "./story-model";
export const layoutAttributes = [
  "fieldId", "bind", "maxLength",
  "tag",
  "style",
  "text",
  "label",
  "children",
  "motion",
  "hover",
  "reveal",
  "presentation",
  "group",
  "editable",
  "required",
  "animation",
  "responsive",
  "anchor",
  "href",
  "page",
  "whatsappMessage",
  "slot",
  "photoRef",
  "formId",
  "icon",
  "defaultImageUrl",
];
export const tags =
  "deck story div header footer main article section aside h1 h2 h3 h4 p small strong b em span ul ol li blockquote details summary br hr a cover photo registration rsvp menu nav drawer gallery table caption thead tbody tfoot tr th td tabs tab counter icon".split(
    " ",
  );
export const styles =
  "display flex flexDirection flexWrap flexBasis flexGrow justifyContent alignItems alignSelf gap rowGap columnGap gridTemplateColumns gridColumn padding paddingLeft paddingRight paddingTop paddingBottom margin marginTop marginBottom marginLeft marginRight width minWidth maxWidth height minHeight maxHeight color background backgroundColor fontFamily fontSize fontStyle fontWeight letterSpacing lineHeight textAlign textTransform textDecoration border borderBottom borderLeft borderRight borderTop borderRadius boxShadow aspectRatio fontVariant fontStretch whiteSpace columnCount textUnderlineOffset gridTemplateRows flexShrink objectFit objectPosition justifyItems placeItems position top right bottom left zIndex overflow overflowX overflowY backdropFilter textShadow order gridRow gridAutoFlow alignContent justifySelf borderTopLeftRadius borderTopRightRadius borderBottomLeftRadius borderBottomRightRadius opacity wordBreak textOverflow overflowWrap".split(
    " ",
  );
export const sdkIcons=["check","arrow-right","star","map-pin","phone","mail","heart","shopping-bag","clock"] as const;
const identifier = /^[a-z][a-z0-9-]{0,39}$/;
export function anchorTarget(href: string) {
  return href.startsWith("#sec_") ? href.slice(5) : href.slice(1);
}
export function safeHref(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length > 500 ||
    /[\s\\<>"'\u0000-\u001f]/.test(value)
  )
    return false;
  if (value.startsWith("#")) return identifier.test(anchorTarget(value));
  return !!value && isSafeCustomerUrl(value);
}
export function inspectLayout(root: Block) {
  let count = 0,
    forms = 0,
    covers = 0;
  const editable: Block[] = [];
  let coverImage: string | undefined;
  const photoCopies: Block[] = [];
  const photos: Block[] = [],
    links: Block[] = [];
  const formSlots: Block[] = [];
  const anchors = new Set<string>(),
    slots = new Set<string>();
  const colors: { node: Block; key: string }[] = [];
  function walk(node: Block, depth: number, insideLink = false, parent?:string) {
    if (
      !node ||
      typeof node !== "object" ||
      Array.isArray(node) ||
      ++count > MAX_LAYOUT_NODES ||
      depth > MAX_LAYOUT_DEPTH
    )
      throw Error("Use up to 300 elements, nested at most 16 levels.");
    if (
      !tags.includes(node.tag) ||
      Object.keys(node).some(
        (k) =>
          !layoutAttributes.includes(k),
      )
    )
      throw Error("Unsupported layout element or attribute: " + node.tag);
    if(node.tag==="deck"){
      if(depth!==0 || !Array.isArray(node.children) || node.children.length<1 || node.children.length>6 || node.children.some(c=>c?.tag!=="section") || Object.keys(node).some(k=>!["tag","children"].includes(k))) throw Error("A cinematic deck must be a page root with 1–6 section children.");
    }
    if(node.tag==="story"){ if(depth!==0) throw Error("Story must be the page root."); validateStory(node); }
    if(node.children!==undefined&&!Array.isArray(node.children))throw Error("Children must be a list.");
    if(node.children?.some(c=>!c||typeof c!=="object"||Array.isArray(c)))throw Error("Invalid child element.");
    const tableChildren:Record<string,string[]>={table:["caption","thead","tbody","tfoot"],thead:["tr"],tbody:["tr"],tfoot:["tr"],tr:["th","td"]};
    if(Object.hasOwn(tableChildren,node.tag)&&(!node.children?.length||node.text!==undefined||node.children.some(c=>!tableChildren[node.tag].includes(c.tag)))) throw Error("Use table > tbody/thead > tr > td/th.");
    if(["caption","thead","tbody","tfoot","tr","th","td"].includes(node.tag)&&(!parent||!tableChildren[parent]?.includes(node.tag)))throw Error("Table elements must be nested inside the table.");
    if(node.tag==="tabs"&&(node.text!==undefined||!node.children||node.children.length<2||node.children.length>6||node.children.some(c=>c.tag!=="tab"))) throw Error("Tabs require 2–6 tab children.");
    if(node.tag==="tab"&&(parent!=="tabs"||(typeof node.label!=="string"||!node.label.trim())||!node.children?.length||node.text!==undefined))throw Error("Each tab requires a label and child content.");
    if(node.tag==="counter"&&(typeof node.text!=="string"||node.children?.length))throw Error("Counter requires text and no children.");
    if(node.tag==="icon"){
      if(!sdkIcons.includes(node.icon as typeof sdkIcons[number])||node.text!==undefined||node.children?.length)throw Error("Use a supported named icon.");
    }else if(node.icon!==undefined)throw Error("Icon name requires tag icon.");
    if (node.anchor !== undefined) {
      if (
        typeof node.anchor !== "string" ||
        !identifier.test(node.anchor) ||
        anchors.has(node.anchor)
      )
        throw Error("Use unique section anchors.");
      anchors.add(node.anchor);
    }
    if (node.tag === "a") {
      if (
        insideLink ||
        [node.href, node.whatsappMessage, node.page].filter(
          (value) => value !== undefined,
        ).length !== 1 ||
        (node.page !== undefined &&
          (typeof node.page !== "string" || !identifier.test(node.page))) ||
        (node.href !== undefined && !safeHref(node.href)) ||
        (node.whatsappMessage !== undefined &&
          (typeof node.whatsappMessage !== "string" ||
            !node.whatsappMessage.trim() ||
            node.whatsappMessage.length > 500))
      )
        throw Error(
          "Use one safe HTTPS, phone, email, section, page or WhatsApp link.",
        );
      links.push(node);
    } else if (
      node.href !== undefined ||
      node.whatsappMessage !== undefined ||
      node.page !== undefined
    )
      throw Error("Links require tag a.");
    if (
      node.tag === "drawer" &&
      (node.text !== undefined || !node.children?.length)
    )
      throw Error("Drawer requires navigation children.");
    if (node.tag === "gallery") {
      if (
        node.text !== undefined ||
        !Array.isArray(node.children) ||
        node.children.length < 2 ||
        node.children.length > 8 ||
        node.children.some((child) => child?.tag !== "photo")
      )
        throw Error("Gallery requires 2–8 named photo slots.");
      if (
        node.presentation !== undefined &&
        !["grid", "carousel"].includes(node.presentation)
      )
        throw Error("Choose grid or carousel gallery.");
    } else if (node.presentation !== undefined)
      throw Error("Presentation is only for gallery.");
    if (
      node.hover !== undefined &&
      !["lift", "zoom", "fade"].includes(node.hover)
    )
      throw Error("Unsupported hover effect.");
    if (
      node.reveal !== undefined &&
      (!["fade", "rise"].includes(node.reveal) ||
        node.motion !== undefined ||
        node.animation !== undefined)
    )
      throw Error("Use one scroll reveal without another entrance animation.");
    if (
      (node.hover !== undefined || node.reveal !== undefined) &&
      [
        "drawer",
        "gallery",
        "registration",
        "rsvp",
        "menu",
        "cover",
        "photo",
        "br",
        "hr",
      ].includes(node.tag)
    )
      throw Error("Effects are for ordinary layout blocks.");
    if (
      node.defaultImageUrl !== undefined &&
      (!["cover", "photo"].includes(node.tag) ||
        !safeDefaultImage(node.defaultImageUrl))
    )
      throw Error(
        "Default image must be a public HTTPS URL on a photo or cover slot.",
      );
    if (node.formId !== undefined && (node.tag !== "registration" || typeof node.formId !== "string" || !identifier.test(node.formId))) throw Error("Use a named form ID only on registration slots.");
    if (node.photoRef !== undefined) {
      if (node.tag !== "photo" || typeof node.photoRef !== "string" ||
          !identifier.test(node.photoRef) || node.slot !== undefined || node.defaultImageUrl !== undefined)
        throw Error("A linked photo must reference one named slot and inherit its image.");
      photoCopies.push(node);
    } else if (node.tag === "photo") {
      if (
        typeof node.slot !== "string" ||
        !identifier.test(node.slot) ||
        slots.has(node.slot)
      )
        throw Error("Use a unique photo slot name.");
      slots.add(node.slot);
      photos.push(node);
    } else if (node.slot !== undefined)
      throw Error("Photo slot requires tag photo.");
    if (
      insideLink &&
      [
        "menu",
        "registration",
        "rsvp",
        "details",
        "summary",
        "drawer",
        "gallery",
        "tabs",
      ].includes(node.tag)
    )
      throw Error("Do not nest interactive elements in a link.");
    if (
      node.motion !== undefined &&
      node.motion !== "fade" &&
      node.motion !== "rise"
    )
      throw Error("Invalid motion effect.");
    if (node.animation !== undefined) {
      if (
        node.motion !== undefined ||
        ["registration", "rsvp", "menu", "cover", "photo", "br", "hr"].includes(
          node.tag,
        )
      )
        throw Error("Use animation on ordinary layout blocks, without motion.");
      validateAnimation(node.animation);
    }
    if (
      node.group !== undefined &&
      (typeof node.group !== "string" ||
        !node.group.trim() ||
        node.group.length > 40 ||
        /[<>]/.test(node.group))
    )
      throw Error("Editor group must be plain text up to 40 characters.");
    if (
      node.editable !== undefined &&
      (typeof node.editable !== "boolean" || node.text === undefined)
    )
      throw Error("Editable flag is only supported on text.");
    if (
      node.required !== undefined &&
      (typeof node.required !== "boolean" ||
        node.text === undefined ||
        node.editable === false)
    )
      throw Error("Required flag is only supported on editable text.");
    if (node.style !== undefined) {
      if (
        !node.style ||
        typeof node.style !== "object" ||
        Array.isArray(node.style)
      )
        throw Error("Invalid style object.");
      for (const [key, value] of Object.entries(node.style)) {
        if (
          typeof value === "string" &&
          /^#[0-9a-f]{6}$/i.test(value) &&
          ["background", "backgroundColor", "color"].includes(key)
        )
          colors.push({ node, key });
        if (
          !styles.includes(key) ||
          typeof value !== "string" ||
          value.length > 160 ||
          !/^[a-zA-Z0-9#%.,() '"\-+\/]+$/.test(value) ||
          /url|image|expression|attr|paint|element|repeat\s*\(\s*\d{3,}/i.test(
            value,
          )
        )
          throw Error(
            "Unsupported style: " +
              key +
              ". Use local colours and layout values.",
          );
        if (key === "opacity" && (!/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(value) || Number(value)<0 || Number(value)>1)) throw Error("Opacity must be 0–1.");
        if (key === "order" && (!/^-?\d+$/.test(value) || Math.abs(Number(value))>100)) throw Error("Use order from -100 to 100.");
        if (
          key === "position" &&
          !["static", "relative", "absolute", "sticky"].includes(value)
        )
          throw Error("Fixed positioning is not allowed.");
        if (
          key === "zIndex" &&
          (!/^-?\d+$/.test(value) || Number(value) < -1 || Number(value) > 20)
        )
          throw Error("Use zIndex from -1 to 20.");
        if (
          key === "backdropFilter" &&
          !/^(none|blur\((?:[0-9]|1[0-9]|20)px\))$/.test(value)
        )
          throw Error("Use blur up to 20px.");
        for (const fn of value.matchAll(/([a-z-]+)\s*\(/gi))
          if (
            ![
              "rgb",
              "rgba",
              "hsl",
              "hsla",
              "clamp",
              "min",
              "max",
              "calc",
              "linear-gradient",
              "radial-gradient",
              "repeat",
              "minmax",
              "var",
              "blur",
            ].includes(fn[1].toLowerCase())
          )
            throw Error("Unsupported CSS function: " + fn[1]);
        if (
          /var\s*\(/i.test(value) &&
          /var\s*\(/i.test(
            value.replace(
              /var\(--(?:accent|accent-text|background|surface|text|muted|border)\)/g,
              "",
            ),
          )
        )
          throw Error("Use only the supported palette tokens.");
      }
    }
    if (node.responsive !== undefined) {
      if (!Array.isArray(node.responsive) || node.responsive.length > 4)
        throw Error("Use up to four responsive widths.");
      const widths = new Set<number>();
      for (const rule of node.responsive) {
        if (
          !rule ||
          typeof rule !== "object" ||
          Object.keys(rule).some((k) => !["maxWidth", "style"].includes(k)) ||
          !Number.isInteger(rule.maxWidth) ||
          rule.maxWidth < 280 ||
          rule.maxWidth > 1600 ||
          widths.has(rule.maxWidth) ||
          !rule.style ||
          typeof rule.style !== "object" ||
          Array.isArray(rule.style)
        )
          throw Error("Invalid responsive rule.");
        widths.add(rule.maxWidth);
        inspectLayout({ tag: "p", text: "validation", style: rule.style });
      }
    }
    if (
      node.label !== undefined &&
      (typeof node.label !== "string" || node.label.length > 60)
    )
      throw Error("Shorten the field label.");
    if (node.children !== undefined && !Array.isArray(node.children))
      throw Error("Children must be a list.");
    if (
      ["registration", "rsvp", "menu", "cover", "photo", "br", "hr"].includes(
        node.tag,
      )
    ) {
      if (node.text !== undefined || node.children?.length)
        throw Error("Use empty slots for cover and forms.");
      if (node.tag === "cover") { covers++; coverImage=node.defaultImageUrl; }
      if (
        node.tag === "registration" ||
        node.tag === "rsvp" ||
        node.tag === "menu"
      )
        { forms++; formSlots.push(node); }
    }
    validateMapping(node);
    if (node.text !== undefined) {
      if (
        typeof node.text !== "string" ||
        node.text.length > 1600 ||
        node.children?.length
      )
        throw Error("Use plain text up to 1600 characters or child elements.");
      if (node.editable !== false) editable.push(node);
    }
    node.children?.forEach((child) =>
      walk(child, depth + 1, insideLink || node.tag === "a",node.tag),
    );
  }
  walk(root, 0);
  const { fields, targets } = resolveFields(editable);
  if (
    forms > 4 ||
    covers > 1 ||
    fields.length < 1 ||
    fields.length > MAX_LAYOUT_FIELDS
  )
    throw Error(
      "Use 1–100 editable text blocks, up to four functional slots and one cover.",
    );
  for (const copy of photoCopies)
    if (!slots.has(copy.photoRef!)) throw Error("Missing photo slot " + copy.photoRef + ".");
  if (photos.length > 8 || links.length > 30)
    throw Error("Use up to eight additional photos and 30 links.");
  for (const link of links)
    if (link.href?.startsWith("#") && !anchors.has(anchorTarget(link.href)))
      throw Error("Link target does not exist: " + link.href);
  return { fields, targets, covers, coverImage, forms, formSlots, colors, photos, photoCopies, links };
}
export function includesTag(node: Block, tag: string): boolean {
  return (
    node.tag === tag ||
    !!node.children?.some((child) => includesTag(child, tag))
  );
}

export function missingLayoutField(root: Block) {
  const field = inspectLayout(root).fields.find(
    (f) => f.required && !f.text?.trim(),
  );
  return field
    ? "Complete " +
        (field.label || "the required text field") +
        " before publishing."
    : "";
}


export function setFieldText(root: Block, index: number, value: string) {
  const { fields, targets } = inspectLayout(root);
  const field = fields[index];
  if (!field || typeof value !== "string" || value.length > (field.maxLength ?? 1600))
    throw Error("Check the selected field and its character limit.");
  for (const target of targets.get(field)!) target.text = value;
}
