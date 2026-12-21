import {moveSiteSection,getSiteSectionOrderState} from "./section-order.js";
import {setSiteSectionVisibility,removeSiteSection} from "./section-management.js";
const shell=new Set(["header","footer"]);
const definition=(manifest,type)=>manifest?.sections?.find(d=>d.type===type);
const known=(manifest,s)=>Boolean(definition(manifest,s.type));
const rows=d=>Array.isArray(d?.sections)?d.sections:[];
const target=(d,id)=>{const found=rows(d).filter(s=>s.id===id);return found.length===1?found[0]:null;};
// Collapsed rows need only the label; expanded rows and mutations still use full checks.
export function flowSectionRowState(doc,manifest,id,expanded){
 if(expanded)return flowSectionState(doc,manifest,id);
 const s=target(doc,id),d=s&&definition(manifest,s.type);
 return {required:Boolean(s&&d&&(d.required===true||shell.has(s.type)))};
}
export function flowSectionLinks(doc,id){
 const found=target(doc,id);if(!found)return [];
 const anchor="#"+id;
 const matches=[];
 const walk=(value,path,section)=>{
  if(!value||typeof value!=="object")return;
  for(const [key,v] of Object.entries(value)){
   const next=path?path+"."+key:key;
   if(typeof v==="string"&&/(href|url)$/i.test(key)&&v.trim()===anchor)matches.push({sectionId:section.id,type:section.type,path:next});
   else if(v&&typeof v==="object")walk(v,next,section);
  }
 };
 for(const s of rows(doc))if(s.id!==id&&s.enabled!==false)walk(s.props,"props",s);
 return matches;
}
export function flowSectionState(doc,manifest,id){
 const s=target(doc,id),d=s&&definition(manifest,s.type);
 if(!s||!d)return {canMoveUp:false,canMoveDown:false,canHide:false,canRestore:false,canRemove:false,required:false,links:[]};
 const links=flowSectionLinks(doc,id);
 const required=d.required===true||shell.has(s.type);
 const visible=rows(doc).filter(i=>i.enabled!==false&&known(manifest,i)&&!shell.has(i.type));
 const order=getSiteSectionOrderState(visible,id,visible.map(i=>i.type));
 return {...order,canHide:s.enabled!==false&&!required&&!links.length,canRestore:s.enabled===false&&!required,canRemove:!required&&!links.length,required,links};
}
export function moveFlowSection(doc,manifest,id,direction){
 const state=flowSectionState(doc,manifest,id);
 if(!(direction==="up"?state.canMoveUp:direction==="down"?state.canMoveDown:false))return doc;
 const visible=rows(doc).filter(i=>i.enabled!==false&&known(manifest,i)&&!shell.has(i.type));
 const moved=moveSiteSection(visible,id,direction,visible.map(i=>i.type));
 let n=0;const ids=new Set(visible.map(s=>s.id));
 return {...doc,sections:rows(doc).map(s=>ids.has(s.id)?moved[n++]:s)};
}
export function changeFlowSectionVisibility(doc,manifest,id,visible){
 const state=flowSectionState(doc,manifest,id);
 if(typeof visible!=="boolean"||!(visible?state.canRestore:state.canHide))return doc;
 const sections=setSiteSectionVisibility(rows(doc),id,visible,manifest);
 return sections===doc.sections?doc:{...doc,sections};
}
export function removeFlowSection(doc,manifest,id){
 if(!flowSectionState(doc,manifest,id).canRemove)return doc;
 const sections=removeSiteSection(rows(doc),id,manifest);
 return sections===doc.sections?doc:{...doc,sections};
}
