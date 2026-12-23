import bio from "../../features/templates/packages/bio-studio/v1/default-document.json" with {type:"json"};
import skill from "../../features/templates/packages/skillbridge-education/v1/default-document.json" with {type:"json"};
import rental from "../../features/templates/packages/rent-anything-auto/v1/default-document.json" with {type:"json"};
import gym from "../../features/templates/packages/gym-membership-manager/v1/default-document.json" with {type:"json"};
import {BIO_PALETTES,applyBioDesign,resolveBioDesign} from "../packages/bio-studio/design-presets.js";
import {SKILL_PALETTES,applySkillPalette,skillPalette} from "../packages/skillbridge-education/design-presets.js";
import {whatsappLink} from "../packages/bio-studio/whatsapp.js";
import {updateFlowBrand} from "./flow-content.js";
import {getSmartStartSteps} from "./smart-start.js";
const BIO="tpl_biostudio_v1",SKILL="tpl_skillbridge_education_v1",RENTAL="tpl_rentanything_auto_v1",GYM="tpl_gym_membership_manager_v1";
const starterFor=id=>id===BIO?bio:id===SKILL?skill:id===RENTAL?rental:id===GYM?gym:null;
const unique=(doc,type)=>{const rows=doc?.sections?.filter(s=>s.type===type)||[];return rows.length===1&&rows[0].enabled!==false?rows[0]:null;};
const definitions=[
 {id:"name",type:"header",key:"brandName",max:100,title:"Every business has a name.",prompt:"What should we call yours?",placeholder:"Your business name"},
 {id:"story",type:"hero",key:"subheadline",max:500,title:"Tell your story.",prompt:"What makes your business special?",placeholder:"We create beautiful handcrafted products…"},
 {id:"contact",type:"contact_info",key:"whatsapp",max:40,title:"Let customers reach you.",prompt:"Enter your business WhatsApp number.",placeholder:"+91"}
];
const rentalQuestions=[
 {id:"name",type:"identity",key:"businessName",max:52,title:"Give your rental business a name.",prompt:"What should customers call your rental service?",placeholder:"Your rental business name"},
 {id:"city",type:"identity",key:"city",max:52,title:"Where do you operate?",prompt:"Enter the city or area where customers can pick up vehicles.",placeholder:"City or service area"},
 {id:"pickup",type:"fleet",key:"pickupPoint",max:52,title:"Choose your pickup location.",prompt:"Where should customers meet you to collect a vehicle?",placeholder:"Pickup point or landmark"},
 {id:"policy",type:"guide",key:"instructions",max:350,title:"Set your booking and pickup policy.",prompt:"Explain your deposit, cancellation, document and return expectations for customers.",placeholder:"Deposit, cancellation, licence, pickup and return rules…"}
];
export function guidedQuestions(packageId,doc,manifest){
 const starter=starterFor(packageId);if(!starter||manifest?.packageId!==packageId)return [];
 if(packageId===RENTAL)return rentalQuestions.flatMap(q=>{const section=unique(doc,q.type),base=unique(starter,q.type),spec=manifest.sections?.find(s=>s.type===q.type)?.propsSchema?.properties?.[q.key];if(!section||!base||spec?.type!=="string"||typeof section.props?.[q.key]!=="string")return [];return [{...q,max:Math.min(q.max,spec.maxLength||q.max),value:section.props[q.key],starter:base.props[q.key]}];});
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
 const expected=packageId===RENTAL?3+(unique(doc,"guide")?1:0):3;
 return q.length===expected&&q.length>0&&q.every(x=>x.value===x.starter)&&!getSmartStartSteps(packageId,doc,manifest.sections).some(x=>x.complete);
}
export function applyGuidedAnswer(packageId,doc,manifest,id,value){
 const q=guidedQuestions(packageId,doc,manifest).find(q=>q.id===id);
 if(!q||typeof value!=="string"||value.length>q.max||value===q.value)return doc;
 if(q.id==="name"&&packageId!==RENTAL)return updateFlowBrand(packageId,doc,value,false);
 const target=unique(doc,q.type);
 const sections=doc.sections.map(s=>s===target?{...s,props:{...s.props,[q.key]:value}}:s);
 return {...doc,site:q.id==="name"&&packageId===RENTAL?{...doc.site,title:value}:doc.site,sections};
}
export function guidedPalettes(packageId){
 if(packageId===GYM)return [
  {id:"forge",label:"Forge",background:"#17191f",foreground:"#fff7ed",accent:"#ff571a",surface:"#24262e",muted:"#a4a7b3"},
  {id:"volt",label:"Volt",background:"#101a18",foreground:"#f0fdf4",accent:"#84cc16",surface:"#1b2924",muted:"#a7b7ad"},
  {id:"steel",label:"Steel",background:"#111827",foreground:"#eff6ff",accent:"#60a5fa",surface:"#1f2937",muted:"#aab7c9"}
 ];
 if(packageId===RENTAL)return [{id:"River",label:"River",background:"#e8f2f5",foreground:"#164b5a"},{id:"Sunset",label:"Sunset",background:"#fff0e5",foreground:"#713b27"},{id:"Orchid",label:"Orchid",background:"#f2eafa",foreground:"#52366d"}];
 const ids=packageId===BIO?["warm","sage","cobalt"]:packageId===SKILL?["sand","sage","academy"]:[];
 const palette=packageId===BIO?BIO_PALETTES:SKILL_PALETTES;
 return ids.map((id,i)=>({id,label:["Editorial","Botanical","Contemporary"][i],background:palette[id].canvas,foreground:palette[id].ink}));
}
export function guidedCurrentPalette(packageId,doc){
 const supported=guidedPalettes(packageId);
 const current=packageId===RENTAL?unique(doc,"identity")?.props?.palette||"River":packageId===GYM?doc?.metadata?.themeTokens?.["gym.palette"]||"forge":packageId===BIO?resolveBioDesign(doc).palette:packageId===SKILL?skillPalette(doc):"";
 return supported.some((item)=>item.id===current)?current:supported[0]?.id||"";
}
export function applyGuidedPalette(packageId,doc,id){
 if(!guidedPalettes(packageId).some(p=>p.id===id))return doc;
 if(packageId===GYM){const palette=guidedPalettes(GYM).find(item=>item.id===id);if(!palette)return doc;return {...doc,metadata:{...doc.metadata,themeTokens:{...(doc.metadata?.themeTokens||{}),"gym.palette":id,"gym.background":palette.background,"gym.foreground":palette.foreground,"gym.accent":palette.accent,"gym.surface":palette.surface,"gym.muted":palette.muted}}};}
 if(packageId===RENTAL){const identity=unique(doc,"identity");if(!identity||identity.props?.palette===id)return doc;return {...doc,sections:doc.sections.map(s=>s===identity?{...s,props:{...s.props,palette:id}}:s),metadata:{...doc.metadata,theme:{...(doc.metadata?.theme||{}),preset:id}}};}
 if(doc?.metadata?.theme?.preset===id)return doc;
 return packageId===BIO?applyBioDesign(doc,{palette:id}):applySkillPalette(doc,id);
}

export function canReopenGuidedStudio({flowEnabled,bioCustomizing,flowPreview,introOpen,tourStep,flowConflict}){
 return Boolean(flowEnabled&&!bioCustomizing&&!flowPreview&&!introOpen&&!tourStep&&!flowConflict);
}
