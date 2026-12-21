import bio from "../packages/bio-studio/default-data.json" with {type:"json"};
import skill from "../packages/skillbridge-education/default-data.json" with {type:"json"};
import {BIO_PALETTES,applyBioDesign} from "../packages/bio-studio/design-presets.js";
import {SKILL_PALETTES,applySkillPalette} from "../packages/skillbridge-education/design-presets.js";
import {whatsappLink} from "../packages/bio-studio/whatsapp.js";
import {updateFlowBrand} from "./flow-content.js";
import {getSmartStartSteps} from "./smart-start.js";
const BIO="tpl_biostudio_v1",SKILL="tpl_skillbridge_education_v1";
const starterFor=id=>id===BIO?bio:id===SKILL?skill:null;
const unique=(doc,type)=>{const rows=doc?.sections?.filter(s=>s.type===type)||[];return rows.length===1&&rows[0].enabled!==false?rows[0]:null;};
const definitions=[
 {id:"name",type:"header",key:"brandName",max:100,title:"Every business has a name.",prompt:"What should we call yours?",placeholder:"Your business name"},
 {id:"story",type:"hero",key:"subheadline",max:500,title:"Tell your story.",prompt:"What makes your business special?",placeholder:"We create beautiful handcrafted products…"},
 {id:"contact",type:"contact_info",key:"whatsapp",max:40,title:"Let customers reach you.",prompt:"Enter your business WhatsApp number.",placeholder:"+91"}
];
export function guidedQuestions(packageId,doc,manifest){
 const starter=starterFor(packageId);if(!starter||manifest?.packageId!==packageId)return [];
 return definitions.flatMap(q=>{
  const item={...q};
  if(packageId===SKILL){if(q.id==="name")Object.assign(item,{title:"Every academy has a name.",placeholder:"Your academy name"});if(q.id==="story")Object.assign(item,{prompt:"What do you help your students learn?",placeholder:"We help students build confidence…"});if(q.id==="contact")Object.assign(item,{key:"phone",prompt:"Enter your academy contact number."});}
  const section=unique(doc,item.type),def=manifest.sections?.find(s=>s.type===item.type),spec=def?.propsSchema?.properties?.[item.key];
  if(!section||!def.editor?.some(f=>f.path==="props."+item.key)||spec?.type!=="string"||typeof section.props?.[item.key]!=="string")return [];
  return [{...item,max:Math.min(item.max,spec.maxLength||item.max),value:section.props[item.key],starter:unique(starter,item.type)?.props?.[item.key]||""}];
 });
}
export function guidedAnswerValid(packageId,q,value){
 if(typeof value!=="string"||!value.trim()||value.length>q.max)return false;
 if(q.id!=="contact")return true;
 return packageId===BIO?Boolean(whatsappLink(value)):/^[+\d\s().-]+$/.test(value)&&/^[1-9]\d{7,14}$/.test(value.replace(/[\s()+.-]/g,""));
}
export function shouldStartGuided(packageId,doc,manifest){
 const q=guidedQuestions(packageId,doc,manifest);
 return q.length===3&&q.every(x=>x.value===x.starter)&&!getSmartStartSteps(packageId,doc,manifest.sections).some(x=>x.complete);
}
export function applyGuidedAnswer(packageId,doc,manifest,id,value){
 const q=guidedQuestions(packageId,doc,manifest).find(q=>q.id===id);
 if(!q||typeof value!=="string"||value.length>q.max||value===q.value)return doc;
 if(q.id==="name")return updateFlowBrand(packageId,doc,value,false);
 const target=unique(doc,q.type);
 return {...doc,sections:doc.sections.map(s=>s===target?{...s,props:{...s.props,[q.key]:value}}:s)};
}
export function guidedPalettes(packageId){
 const ids=packageId===BIO?["warm","sage","cobalt"]:packageId===SKILL?["sand","sage","academy"]:[];
 const palette=packageId===BIO?BIO_PALETTES:SKILL_PALETTES;
 return ids.map((id,i)=>({id,label:["Editorial","Botanical","Contemporary"][i],background:palette[id].canvas,foreground:palette[id].ink}));
}
export function applyGuidedPalette(packageId,doc,id){
 if(!guidedPalettes(packageId).some(p=>p.id===id)||doc?.metadata?.theme?.preset===id)return doc;
 return packageId===BIO?applyBioDesign(doc,{palette:id}):applySkillPalette(doc,id);
}

export function canReopenGuidedStudio({flowEnabled,bioCustomizing,flowPreview,introOpen,tourStep,flowConflict}){
 return Boolean(flowEnabled&&!bioCustomizing&&!flowPreview&&!introOpen&&!tourStep&&!flowConflict);
}
