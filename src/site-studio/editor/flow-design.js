// Design-only snapshots, kept in memory within the current editor session.
const packages=new Set(["tpl_biostudio_v1","tpl_skillbridge_education_v1"]);
const own=(o,k)=>Object.hasOwn(o||{},k);
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
const keys=["theme","bioDesign"];
export const supportsFlowDesign=id=>packages.has(id);
export function captureFlowLook(packageId,doc){
 if(!supportsFlowDesign(packageId)||!Array.isArray(doc?.sections))return null;
 return {packageId,metadata:Object.fromEntries(keys.filter(k=>own(doc.metadata,k)&&(k!=="bioDesign"||packageId==="tpl_biostudio_v1")).map(k=>[k,clone(doc.metadata[k])])),layouts:doc.sections.map(s=>({id:s.id,type:s.type, ...(own(s.props,"layoutVariant")?{layoutVariant:s.props.layoutVariant}:{})}))};
}
export function restoreFlowLook(packageId,doc,look){
 if(!supportsFlowDesign(packageId)||look?.packageId!==packageId||!Array.isArray(doc?.sections)||!Array.isArray(look.layouts))return doc;
 const metadata={...doc.metadata};
 for(const k of keys){if(k==="bioDesign"&&packageId!=="tpl_biostudio_v1")continue;if(own(look.metadata,k))metadata[k]=clone(look.metadata[k]);else delete metadata[k];}
 const sections=doc.sections.map(s=>{
  const matches=look.layouts.filter(l=>l.id===s.id&&l.type===s.type);
  if(matches.length!==1)return s;
  const l=matches[0],props={...s.props};
  if(own(l,"layoutVariant")){if(typeof l.layoutVariant!=="string")return s;props.layoutVariant=l.layoutVariant;}else delete props.layoutVariant;
  return {...s,props};
 });
 return {...doc,metadata,sections};
}
export const flowLookEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function commitFlowPreview(current,preview){
 return preview&&preview.base===current?preview.candidate:current;
}
