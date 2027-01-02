import { mappedImage } from "./image-map";
import { prepareBindings, applyAnnotations } from "./field-map";
import { inspectLayout, safeHref, tags, styles, safeDefaultImage, type Block } from "./layout";
import { packageForLayout } from "./import-html";

import {MAX_SOURCE_BYTES,MAX_PACKAGE_BYTES} from "./limits";
export {MAX_SOURCE_BYTES,MAX_PACKAGE_BYTES} from "./limits";

function inertRoot(source: string) {
  if (
    source.length > MAX_SOURCE_BYTES ||
    new TextEncoder().encode(source).length > MAX_SOURCE_BYTES
  )
    throw Error("Choose HTML up to 5 MB.");
  const template = document.createElement("template");
  template.innerHTML = source;
  return template.content;
}

// Stable candidates from the inert document. No imported DOM is mounted.
function sectionNodes(root: DocumentFragment) {
  const candidates = new Set<HTMLElement>();
  for (const heading of Array.from(root.querySelectorAll("h1,h2,h3,h4")).slice(
    0,
    200,
  )) {
    let el = heading.parentElement;
    for (
      let i = 0;
      el && i < 4 && candidates.size < 60;
      i++, el = el.parentElement
    ) {
      if (el.querySelectorAll("*").length <= 140 && el.textContent?.trim())
        candidates.add(el);
    }
    if (candidates.size >= 60) break;
  }
  return [...candidates];
}

export function importSections(source: string) {
  return sectionNodes(inertRoot(source)).map((el, index) => ({
    index,
    label: (
      el.querySelector("h1,h2,h3,h4")?.textContent ||
      el.textContent ||
      "Section"
    )
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 80),
    elements: el.querySelectorAll("*").length + 1,
  }));
}

// Inert conversion. Never attach an imported stylesheet or markup to the live document.
export function adaptHTML(source: string, sectionIndex?: number) {
  const root = inertRoot(source);
  prepareBindings(root);
  const selected =
    sectionIndex === undefined ? undefined : sectionNodes(root)[sectionIndex];
  if (sectionIndex !== undefined && !selected)
    throw Error("Choose a valid section.");
  const name =
    root.querySelector("title")?.textContent?.trim() ||
    root.querySelector("h1")?.textContent?.trim() ||
    "Imported design";
  const notices: Record<string, number> = {};
  const warn = (key: string) => {
    notices[key] = (notices[key] || 0) + 1;
  };
  if (selected)
    warn(
      "Only the selected section is imported. The rest of the page is omitted",
    );
  const rules: {
    selector: string;
    values: Record<string, string>;
    priority: number;
    order: number;
    maxWidth?: number;
  }[] = [];
  const cssKey = (k: string) =>
    k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  const safe = (key: string, value: string) => {
    if (!styles.includes(key)) return false;
    try {
      inspectLayout({ tag: "p", text: "test", style: { [key]: value } });
      return true;
    } catch {
      return false;
    }
  };
  function declarations(d: CSSStyleDeclaration) {
    const result: Record<string, string> = {};
    for (let i = 0; i < d.length; i++) {
      const prop = d.item(i),
        key = cssKey(prop),
        value = d
          .getPropertyValue(prop)
          .trim()
          .replace(
            /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/i,
            (_, r, g, b) =>
              "#" +
              [r, g, b]
                .map((x) => Number(x).toString(16).padStart(2, "0"))
                .join(""),
          );
      if (safe(key, value)) result[key] = value;
      else warn("Unsupported CSS declarations removed");
      if (d.getPropertyPriority(prop)) warn("CSS priority simplified");
    }
    return result;
  }
  for (const el of root.querySelectorAll("style")) {
    // No remote requests: constructed stylesheets never adopted, imports removed.
    const input = el.textContent || "";
    const stripped = input.replace(/@import[^;]*;/gi, "");
    if (stripped !== input) warn("External CSS imports omitted");
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(stripped);
      function ruleList(list: CSSRule[], maxWidth?: number) {
        for (const rule of list) {
          if (rule instanceof CSSMediaRule && !maxWidth) {
            const m = /^\(max-width:\s*(\d+)px\)$/.exec(rule.conditionText);
            if (m && Number(m[1]) >= 280 && Number(m[1]) <= 1600) {
              ruleList(Array.from(rule.cssRules), Number(m[1]));
              continue;
            }
          }
          if (!(rule instanceof CSSStyleRule)) {
            warn("Unsupported media queries, fonts and nested CSS omitted");
            continue;
          }
          const values = declarations(rule.style);
          for (const selector of rule.selectorText
            .split(",")
            .map((s) => s.trim())) {
            if (
              rules.length >= 500 ||
              selector.length > 180 ||
              !/^[a-zA-Z0-9_*.#\s>+~-]+$/.test(selector)
            ) {
              warn("Advanced CSS selectors omitted");
              continue;
            }
            const priority =
              (selector.match(/#/g)?.length || 0) * 10000 +
              (selector.match(/\./g)?.length || 0) * 100 +
              selector.split(/[\s>+~]+/).length;
            rules.push({
              selector,
              values,
              priority,
              order: rules.length,
              maxWidth,
            });
          }
        }
      }
      ruleList(Array.from(sheet.cssRules));
    } catch {
      warn("Stylesheet could not be read");
    }
  }
  rules.sort((a, b) => a.priority - b.priority || a.order - b.order);
  const scope = selected ?? root;
  if (scope.querySelector('input[type="file"]'))
    warn("Visitor file uploads are unavailable. Ask visitors to share files separately");
  if (scope.querySelector('input[type="password"]'))
    warn("Visitor accounts and sign-in cannot be imported");
  if (scope.querySelector('[data-payment], [data-razorpay], [autocomplete^="cc-"], script[src*="razorpay"], script[src*="stripe"]'))
    warn("Checkout cannot collect payments. Review payment buttons and instructions");
  // Imported IDs may contain arbitrary characters or duplicate names. Map only
  // unique source IDs to safe, generated anchors and resolve after conversion.
  const sourceIds = new Map<string, string | null>();
  const idNodes = [...(selected?.id ? [selected] : []), ...scope.querySelectorAll("[id]")];
  for (const node of idNodes) {
    if (!node.id) continue;
    sourceIds.set(node.id, sourceIds.has(node.id) ? null : "import-section-" + (sourceIds.size + 1));
  }
  const renderedAnchors = new Set<string>();
  function attachAnchor(node: HTMLElement, block: Block): Block {
    const anchor = sourceIds.get(node.id);
    if (anchor) {
      return { ...block, anchor };
    }
    return block;
  }
  let keptLinks = 0;
  let photoCount = 0;
  let seenCover = false,
    seenForm = false,
    count = 0;
  function read(node: Node, depth: number): Block[] {
    if (depth > 28 || ++count > 12000)
      throw Error(
        "Imported HTML is too deeply nested or large. Upload a smaller page section.",
      );
    if (node.nodeType === 3) {
      const value = node.textContent?.replace(/\s+/g, " ").trim();
      return value ? [{ tag: "span", text: value }] : [];
    }
    if (node.nodeType === 8) return [];
    if (!(node instanceof HTMLElement)) {
      warn("SVG or unsupported graphic omitted");
      return [];
    }
    const tag = node.localName;
    if (["style", "title", "meta"].includes(tag)) return [];
    if (
      [
        "script",
        "link",
        "iframe",
        "object",
        "embed",
        "template",
        "noscript",
        "video",
        "audio",
        "canvas",
      ].includes(tag)
    ) {
      warn("Scripts, external assets and embeds omitted");
      return [];
    }
    if (node.hidden || node.style.display === "none") {
      warn("Hidden elements omitted");
      return [];
    }
    if (tag === "form" || ["input", "select", "textarea"].includes(tag)) {
      warn("Custom form controls omitted; add a native registration slot");
      return [];
    }
    if (node.getAttributeNames().some((k) => k.startsWith("on")))
      warn("Event handlers removed");
    const slot = node.getAttribute("data-bmw");
    if (slot === "cover" || tag === "img" || tag === "picture") {
      const img = tag === "img" ? node : node.querySelector("img");
      if (img instanceof HTMLImageElement && img.matches("[data-bmw-field],[data-bmw-bind]")) {
        if (tag === "picture" || img.hasAttribute("srcset")) warn("Responsive sources omitted for mapped photo");
        if (img.hasAttribute("src")) warn("External default image retained; confirm reuse rights before saving");
        return [attachAnchor(node, mappedImage(img))];
      }
      const url = img?.getAttribute("src");
      const label = (img?.getAttribute("alt") || (seenCover ? "Photo " + (photoCount+1) : "Cover photo")).slice(0,60);
      const defaults = safeDefaultImage(url) ? {defaultImageUrl:url} : {};
      if (url && !safeDefaultImage(url)) warn("Non-HTTPS or embedded image replaced with an editable slot");
      if (safeDefaultImage(url)) warn("External default image retained; confirm reuse rights before saving");
      if (!seenCover) {
        seenCover = true;
        return [attachAnchor(node,{tag:"cover",label,...defaults})];
      }
      if (photoCount >= 8) {warn("Additional images beyond eight photo slots omitted");return [];}
      return [attachAnchor(node,{tag:"photo",slot:"photo-"+(++photoCount),label,...defaults})];
    }
    if (slot && ["registration", "rsvp", "menu"].includes(slot)) {
      if (seenForm) throw Error("Use only one supported interactive slot.");
      seenForm = true;
      return [attachAnchor(node,{ tag: slot })];
    }
    const href = node.getAttribute("href")?.trim();
    const fragment = href?.startsWith("#") ? sourceIds.get(href.slice(1)) : undefined;
    const destination = fragment ? "#" + fragment : href?.startsWith("#") ? undefined : href;
    const simpleLink = tag === "a" && safeHref(destination) &&
      !node.children.length && !!node.textContent?.trim() && keptLinks < 30 &&
      !node.hasAttribute("download") && !node.hasAttribute("onclick");
    const whatsapp = simpleLink && /^https:\/\/(?:[a-z0-9-]+\.)*(?:wa\.me|whatsapp\.com)(?:[/:?#]|$)/i.test(destination);
    const keepLink = simpleLink && !whatsapp;
    if (keepLink) {
      keptLinks++;
      if (!fragment) warn("External links retained. Verify destinations and replace sample contact details");
    } else if (whatsapp) {
      warn("WhatsApp links converted to text. Use a catalogue with a configured business number");
    } else if (tag === "a" || tag === "button") {
      warn("Links and buttons converted to text; original actions omitted");
    }
    const matches = rules.filter((rule) => {
      try {
        return node.matches(rule.selector);
      } catch {
        warn("Invalid selector omitted");
        return false;
      }
    });
    const inline = declarations(node.style);
    function cascade(width?: number) {
      const style: Record<string, string> = {};
      for (const rule of matches)
        if (
          rule.maxWidth === undefined ||
          (width !== undefined && width <= rule.maxWidth)
        )
          Object.assign(style, rule.values);
      return Object.assign(style, inline);
    }
    const style = cascade();
    const widths = [
      ...new Set(
        matches.flatMap((r) => (r.maxWidth === undefined ? [] : [r.maxWidth])),
      ),
    ].sort((a, b) => b - a);
    if (widths.length > 4) warn("Additional responsive widths omitted");
    let previous = style;
    const responsive = widths.slice(0, 4).map((maxWidth) => {
      const current = cascade(maxWidth);
      const changed = Object.fromEntries(
        Object.entries(current).filter(([k, v]) => previous[k] !== v),
      );
      previous = current;
      return { maxWidth, style: changed };
    });
    if (style.display === "none") {
      warn("Hidden elements omitted");
      return [];
    }
    const mapped = keepLink ? "a" : tag === "a" || tag === "button" ? "span" : tags.includes(tag) && tag !== "photo" ? tag : "div";
    if (mapped !== tag && !["a", "button"].includes(tag))
      warn("Unsupported wrappers replaced");
    const children = Array.from(node.childNodes).flatMap((n) =>
      read(n, depth + 1),
    );
    if (
      !children.length && !node.hasAttribute("data-bmw-field") && !node.hasAttribute("data-bmw-bind") &&
      !["br", "hr"].includes(mapped) &&
      !Object.keys(style).length
    )
      return [];
    const block: Block = { tag: mapped };
    if (keepLink) block.href = destination;
    if (Object.keys(style).length) block.style = style;
    if (responsive.length) block.responsive = responsive;
    const label = node.getAttribute("data-label");
    if (label) block.label = label.slice(0, 60);
    const motion = node.getAttribute("data-motion");
    if (motion === "fade" || motion === "rise") block.motion = motion;
    if (
      children.length === 1 &&
      children[0].tag === "span" &&
      children[0].text !== undefined &&
      !children[0].style &&
      !children[0].responsive &&
      !children[0].motion &&
      !children[0].fieldId && !children[0].bind && !children[0].group &&
      !children[0].label &&
      !children[0].anchor
    )
      block.text = children[0].text;
    else if (children.length) block.children = children;
    applyAnnotations(node, block);
    return [attachAnchor(node,block)];
  }
  const layout: Block = {
    tag: "div",
    children: (selected ? [selected] : Array.from(root.childNodes)).flatMap(
      (n) => read(n, 1),
    ),
  };
  function collectAnchors(block: Block) {
    if (block.anchor) renderedAnchors.add(block.anchor);
    block.children?.forEach(collectAnchors);
  }
  collectAnchors(layout);
  function resolveLinks(block: Block) {
    if (block.tag === "a" && block.href?.startsWith("#") && !renderedAnchors.has(block.href.slice(1))) {
      block.tag = "span";
      delete block.href;
      warn("Section link target was removed during conversion; review this action");
    }
    block.children?.forEach(resolveLinks);
  }
  resolveLinks(layout);
  const spec = packageForLayout(layout, name);
  if (new TextEncoder().encode(JSON.stringify(spec)).length > MAX_PACKAGE_BYTES)
    throw Error(
      "Converted design exceeds the 256 KB package limit. Import a smaller page.",
    );
  return {
    spec,
    notices: Object.entries(notices).map(
      ([label, n]) => label + " (" + n + ")",
    ),
  };
}


// Inspect inert nodes before conversion so owners can decide whether losing
// browser behaviour is acceptable. Do not mount or run imported content.
export function htmlLimitations(source:string){
 const root=inertRoot(source);
 const checks=[
  ["script","Script elements are omitted. JavaScript interactions will need native widgets."],
  ["canvas","Canvas drawing, scratch cards and games need a native equivalent."],
  ["iframe,object,embed","Embedded pages and objects will be omitted."],
  ["video,audio","Embedded audio and video will be omitted."],
  ["form,input,select,textarea","Form controls need a native registration slot."],
  ["link[rel~=stylesheet]","Linked CSS will be omitted. Include supported styles in the source."],
  ["svg","Inline SVG graphics may be omitted."],
 ];
 const messages=checks.flatMap(([selector,label])=>{
    const count=root.querySelectorAll(selector).length;
    return count?[label+" ("+count+")"]:[];
 });
 if(Array.from(root.querySelectorAll("*")).some(el=>el.getAttributeNames().some(key=>/^on/i.test(key))))
   messages.push("Inline event handlers will be removed.");
 return messages;
}
