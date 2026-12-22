import {whatsappLink} from "../packages/bio-studio/whatsapp.js";
// Conservative local format checks. No destination is fetched or opened.
export function inspectCustomerDestination(raw,ids){
 const value=typeof raw==="string"?raw.trim():"";
 if(!value||value==="#")return {kind:"missing",ok:false,label:"No destination configured"};
 if(value.startsWith("#")){const id=value.slice(1),ok=ids.includes(id);return {kind:"internal",ok,id,label:ok?"Section found":"Target section missing or hidden"};}
 if(/^tel:/i.test(value))return {kind:"phone",ok:/^\+?[1-9]\d{7,14}$/.test(value.slice(4)),label:"Phone format only"};
 if(/^mailto:/i.test(value))return {kind:"email",ok:/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(value.slice(7)),label:"Email format only"};
 const m=/^https:\/\/([a-z0-9.-]+)(?::(\d{1,5}))?([/?#][^\s\\]*)?$/i.exec(value);
 if(!m||m[1].split(".").some(part=>!part||part.startsWith("-")||part.endsWith("-"))||(m[2]&&(+m[2]<1||+m[2]>65535)))return {kind:"unsupported",ok:false,label:"Unsupported or invalid destination"};
 const host=m[1].toLowerCase();
 if(host==="wa.me"){const n=/^\/(\d+)(?:[?#]|$)/.exec(m[3]||"")?.[1]||"";return {kind:"whatsapp",ok:/^[1-9]\d{7,14}$/.test(n),label:"WhatsApp number format only",destination:n};}
 return {kind:"external",ok:true,label:"HTTPS address format only",destination:host};
}
export function checkCustomerLinks(entries,ids){return entries.map(entry=>({...entry,...inspectCustomerDestination(entry.href,ids)}));}
export function checkBioCustomerContact(doc){const c=doc?.sections?.find(s=>s.type==="contact_info"&&s.enabled!==false);const href=whatsappLink(c?.props?.whatsapp);return href?inspectCustomerDestination(href,[]):{kind:"whatsapp",ok:false,label:"Configure your business WhatsApp number"};}

// Match Guided Studio automatic sizing while retaining explicit device choices.
export function resolveCustomerPreviewDevice(initialDevice, narrowViewport = false) {
  if (initialDevice === "mobile" || initialDevice === "tablet" || initialDevice === "desktop") return initialDevice;
  return narrowViewport ? "mobile" : "desktop";
}
