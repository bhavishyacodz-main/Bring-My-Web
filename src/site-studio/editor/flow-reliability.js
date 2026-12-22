import {normalizeBioPanel} from "../packages/bio-studio/draft-recovery.js";
export function canAutoSave(state){
 return Boolean(state.enabled&&state.scope&&state.dirty&&state.online&&!state.busy&&!state.invalid&&!state.blocked&&!state.panelOpen&&!state.customizing&&!state.preview);
}
export function flowSaveStatus({online,dirty,protectedDraft,busy,conflict,failed}){
 if(busy)return "Saving draft…";
 if(conflict)return "Newer saved version · Your edits need review";
 if(!dirty)return "All changes saved";
 if(!online)return protectedDraft?"Offline · Draft retained in this tab":"Offline · Keep this editor open";
 if(failed)return protectedDraft?"Not synced · Draft retained in this tab":"Not saved · Keep this editor open";
 return protectedDraft?"Draft retained in this tab · Waiting to save":"Unsaved changes";
}
const contextKey=scope=>"bmw-flow-context-v1:"+scope;
export function normalizeFlowContext(value,doc){
 if(!value||!Array.isArray(doc?.sections))return null;
 const device=["auto","desktop","tablet","mobile"].includes(value.device)?value.device:"auto";
 const section=typeof value.section==="string"&&doc.sections.some(s=>s.type===value.section)?value.section:"";
 const panel=typeof value.panel==="string"?normalizeBioPanel(value.panel,doc):"";
 const scroll=Number.isFinite(value.scroll)?Math.max(0,Math.min(100000,value.scroll)):0;
 return {device,section,panel,scroll};
}
export function readFlowContext(storage,scope,doc){
 if(!scope)return null;
 try{const r=JSON.parse(storage.getItem(contextKey(scope)));return r?.version===1&&r.scope===scope?normalizeFlowContext(r.context,doc):null;}catch{return null;}
}
export function writeFlowContext(storage,scope,context,doc){
 if(!scope)return false;
 try{storage.setItem(contextKey(scope),JSON.stringify({version:1,scope,context:normalizeFlowContext(context,doc)}));return true;}catch{return false;}
}
// Read only the exact recovery record; never merge a stale revision into a newer draft.
export function readConflictCopy(storage,scope,validate){
 if(!scope)return null;
 try{const r=JSON.parse(storage.getItem(scope));return r?.version===1&&r.scope===scope&&r.document&&typeof r.document==="object"&&!Array.isArray(r.document)&&validate(r.document)?r.document:null;}catch{return null;}
}

// Explicit navigation restoration, never triggered by selecting a canvas field.
export function restoreEditorViewport(browser,position){
 if(!Number.isFinite(position)||typeof browser?.requestAnimationFrame!=="function"||typeof browser?.scrollTo!=="function")return false;
 browser.requestAnimationFrame(()=>browser.scrollTo({top:Math.max(0,position),behavior:"instant"}));return true;
}

export function clearFlowContext(storage,scope){if(!scope)return true;try{storage.removeItem(contextKey(scope));return true;}catch{return false;}}
