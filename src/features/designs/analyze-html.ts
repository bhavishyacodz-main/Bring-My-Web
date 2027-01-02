import { MAX_SOURCE_BYTES } from "./limits";
import { prepareBindings, applyAnnotations, resolveFields } from "./field-map";
import type { Block } from "./layout";

const signals: [string, string][] = [
  ["h1,h2,h3,h4,h5,h6", "Heading"], ["p,blockquote", "Paragraph"],
  ["button,[role=button]", "Button"], ["li", "List item"], ["address", "Address"],
  ["label,legend,[placeholder]", "Form label"], ["summary", "FAQ"],
  ["time,[datetime]", "Date or time"], ["img,picture", "Image"],
  ["video,audio,source", "Media"], ["[data-bmw-repeat]", "Repeated group"],
  ["canvas,script", "Script or canvas"],
];
const hints = /countdown|recipient|sender|greeting|name|description|logo|gallery|testimonial|product|price|faq|card|certificate|coupon|message|game|address|map|apology|letter|secret/i;

export function analyzeHTML(source: string) {
  if (new TextEncoder().encode(source).length > MAX_SOURCE_BYTES) throw Error("Choose HTML up to 5 MB.");
  const template = document.createElement("template");
  template.innerHTML = source;
  const root = template.content;
  const nodes = root.querySelectorAll("*");
  if (nodes.length > 12000) throw Error("Analyze a smaller section with fewer than 12,000 elements.");
  const ids = new Set(Array.from(nodes, node => node.id).filter(Boolean));
  const detected = new Map<string, number>();
  const issues: string[] = [];
  const annotated: Block[] = [];
  try { prepareBindings(root); } catch (error) { issues.push((error as Error).message); }
  function add(kind: string) { detected.set(kind, (detected.get(kind) ?? 0) + 1); }
  for (const [index, el] of nodes.entries()) {
    if (!(el instanceof HTMLElement)) continue;
    const path = el.localName + " · element " + (index+1);
    for (const [selector, name] of signals) if (el.matches(selector)) add(name);
    const hint = [el.id,el.className,el.dataset.bmwLabel,el.dataset.bmwField,el.dataset.bmwType,el.getAttribute("alt")].join(" ").match(hints);
    if (hint) add("Possible " + hint[0].toLowerCase());
    const href = el.getAttribute("href");
    if (el.localName === "a" && href) {
      const kind = href.startsWith("#") ? "Navigation" : /^tel:/i.test(href) ? "Phone" :
        /^mailto:/i.test(href) ? "Email" : /wa\.me|whatsapp\.com/i.test(href) ? "WhatsApp" :
        /maps\.app|maps\.google|google\.com\/maps/i.test(href) ? "Map" :
        /instagram\.com|facebook\.com|linkedin\.com|youtube\.com/i.test(href) ? "Social link" : "Link";
      add(kind);
      if (href.startsWith("#") && href.length > 1 && !ids.has(href.slice(1)))
        issues.push(path + " · Check the missing section " + href.slice(0,60));
    }
    if (el.matches("script[src],link[rel=stylesheet]")) issues.push(path + " · External dependency blocked in preview.");
    const css = el.localName === "style" ? el.textContent ?? "" : el.getAttribute("style") ?? "";
    if (/background[^;{}]*url\(/i.test(css)) add("Background image");
    if (/color\s*:|#[a-f0-9]{3,8}\b/i.test(css)) add("Colour");
    if (/font(-family)?\s*:/i.test(css)) add("Font");
    if (/--[\w-]+\s*:/.test(css)) add("Theme variable");
    if (!el.matches("[data-bmw-field],[data-bmw-bind]")) continue;
    if (el instanceof HTMLImageElement) {
      add(el.hasAttribute("data-bmw-bind") ? "Linked image" : "Image field");
      continue;
    }
    try {
      if (el.children.length || el.matches("script,style,textarea,template,iframe,noscript,title"))
        throw Error("Map a plain text leaf inside this element.");
      const block: Block = { tag: el.localName, text: el.textContent ?? "" };
      applyAnnotations(el, block);
      annotated.push(block);
    } catch (e) { issues.push(path + " · " + (e as Error).message); }
  }
  try { resolveFields(annotated); } catch (e) { issues.push((e as Error).message); }
  return { detected: [...detected], issues, fields: issues.length ? [] : annotated.filter(node => node.fieldId) };
}
