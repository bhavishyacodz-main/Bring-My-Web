import { MAX_SOURCE_BYTES } from "./limits";
import { cleanSource, shellSource } from "./import-report";

export const previewPolicy = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "connect-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
].join("; ");

export function previewProblem(source: string) {
  if (!source.startsWith("<")) return "Paste a standalone HTML document.";
  if (
    source.length > MAX_SOURCE_BYTES ||
    new TextEncoder().encode(source).byteLength > MAX_SOURCE_BYTES
  )
    return "HTML preview supports files up to 5 MB.";
  if (shellSource(source))
    return "This Next.js page needs its build files. Supply a self-contained HTML export.";
  return "";
}

export function sourceLine(raw: string, line: number) {
  const normalized = raw.replace(/\r\n?/g, "\n");
  const html = cleanSource(normalized);
  if (!Number.isInteger(line) || line < 1 || !html) return;
  let offset = 0;
  for (let n = 1; n < line; n++) {
    const newline = html.indexOf("\n", offset);
    if (newline === -1) return;
    offset = newline + 1;
  }
  const next = html.indexOf("\n", offset);
  const prefix = normalized.indexOf(html);
  return [prefix + offset, prefix + (next < 0 ? html.length : next)] as const;
}

const reports = {
  ready: "Document loaded",
  error: "JavaScript error",
  promise: "Unhandled promise rejection",
  resource: "Resource failed to load",
  policy: "Blocked by preview policy",
};
export function readPreviewEvent(data: unknown) {
  if (typeof data !== "string" || data.length > 80) return;
  const match =
    /^bmw-preview:(ready|error|promise|resource|policy):(\d{1,8}):([a-z-]{0,32})$/.exec(
      data,
    );
  if (!match) return;
  const [, code, line, directive] = match;
  return {
    line: Number(line),
    text:
      reports[code as keyof typeof reports] +
      (Number(line) ? " · line " + line : "") +
      (directive ? " · " + directive : ""),
  };
}

// No source values, cookies, app state, or command handlers cross the boundary.
// The single-line prefix keeps line numbers aligned with the cleaned HTML.
const observer = `(()=>{let remaining=20;const emit=(kind,line=0,rule="")=>{
 if(remaining-->0)parent.postMessage("bmw-preview:"+kind+":"+line+":"+rule,"*");
};
const values=new Map();
Object.defineProperty(window,"BMWFields",{value:Object.freeze({get:id=>values.get(id)})});
addEventListener("DOMContentLoaded",()=>{
 for(const el of document.querySelectorAll("[data-bmw-field]")){
 const id=el.getAttribute("data-bmw-field");
 if(!el.children.length&&!el.matches("img,script,style,template,noscript,iframe,title,textarea")&&/^[a-z][a-z0-9_-]{0,63}$/.test(id)&&!values.has(id))values.set(id,el.textContent);
 }
 for(const el of document.querySelectorAll("[data-bmw-bind]")){
 const id=el.getAttribute("data-bmw-bind");
 if(values.has(id)&&!el.children.length&&!el.textContent.trim()&&el.matches("h1,h2,h3,h4,h5,h6,p,span,em,strong,b,button,label,li,small,blockquote,div"))el.textContent=values.get(id);
 }
 window.dispatchEvent(new Event("bmw:fields-ready"));
},{once:true});
addEventListener("error",e=>emit(e.target===window?"error":"resource",e.lineno||0),true);
addEventListener("unhandledrejection",()=>emit("promise"));
addEventListener("securitypolicyviolation",e=>emit("policy",e.lineNumber||0,e.effectiveDirective));
addEventListener("DOMContentLoaded",()=>emit("ready"),{once:true});
document.addEventListener("click",e=>{const a=e.target.closest?.("a[href]");if(a&&!a.getAttribute("href").startsWith("#"))e.preventDefault()},true);
})()`.replace(/\n/g, " ");

export function previewDocument(source: string) {
  const problem = previewProblem(source);
  if (problem) throw Error(problem);
  const prefix =
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    previewPolicy +
    '"><meta name="referrer" content="no-referrer"><meta http-equiv="x-dns-prefetch-control" content="off"><script>' +
    observer +
    "</script>";
  return (
    prefix +
    source.replace(/^<!doctype\s+html\s*>/i, (match) =>
      match.replace(/[^\n]/g, " "),
    )
  );
}
