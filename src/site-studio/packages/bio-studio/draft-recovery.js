// Local tab-scoped recovery is not a server save or publication. Never store signed image URLs.
const PREFIX="bringmyweb:bio-recovery:v1:";
export function bioRecoveryScope(owner,project,draft){if(![owner,project,draft].every(v=>typeof v==="string"&&v.length&&v.length<=128))return "";return PREFIX+[owner,project,draft].map(encodeURIComponent).join(":");}
export function readBioRecovery(storage,key,revision,savedDocument,validate=()=>true){
 if(!key||revision==null)return {status:"none"};
 try{const raw=storage.getItem(key);if(!raw)return {status:"none"};const record=JSON.parse(raw);
 if(record?.version!==1||record.scope!==key||!record.document||typeof record.document!=="object")return {status:"invalid"};
 if(JSON.stringify(record.document)===JSON.stringify(savedDocument)){storage.removeItem(key);return {status:"none"};}
 if(record.revision!==revision)return {status:"conflict"};
 if(!validate(record.document))return {status:"invalid"};
 return {status:"recovered",document:record.document};
 }catch{return {status:"unavailable"};}
}
export function writeBioRecovery(storage,key,revision,document){if(!key||revision==null)return false;try{storage.setItem(key,JSON.stringify({version:1,scope:key,revision,document}));return true;}catch{return false;}}
export function clearBioRecovery(storage,key){if(!key)return true;try{storage.removeItem(key);return true;}catch{return false;}}
export function bioTabStorage(){try{return window.sessionStorage;}catch{return null;}}
export function normalizeBioPanel(value,document){
 if(["hub","styles","colours","products","settings"].includes(value))return value;
 if(typeof value!=="string")return "";
 if(value.startsWith("section:"))return document?.sections?.some(s=>s.enabled!==false&&s.id===value.slice(8))?value:"hub";
 if(value.startsWith("product:"))return document?.sections?.find(s=>s.type===(["skillbridge-education","universal-business","leadflow-digital-agency"].includes(document?.metadata?.templateFamily)?"services":"products"))?.props?.items?.some(p=>p.id===value.slice(8))?value:"products";
 return value?"hub":"";
}
