import bio from "../../features/templates/packages/bio-studio/v1/default-document.json" with {type:"json"};
import skill from "../../features/templates/packages/skillbridge-education/v1/default-document.json" with {type:"json"};
import rental from "../../features/templates/packages/rent-anything-auto/v1/default-document.json" with {type:"json"};
import gym from "../../features/templates/packages/gym-membership-manager/v1/default-document.json" with {type:"json"};
import {BIO_PALETTES,applyBioDesign,resolveBioDesign} from "../packages/bio-studio/design-presets.js";
import {SKILL_PALETTES,applySkillPalette,skillPalette} from "../packages/skillbridge-education/design-presets.js";
import {whatsappLink} from "@/lib/whatsapp-link.js";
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
const APPEARANCE_STATUS=Object.freeze({success:"#15803d",warning:"#a16207",error:"#b91c1c"});
const colorLuminance=value=>{const parts=String(value||"").match(/[0-9a-f]{2}/gi);if(!/^#[0-9a-f]{6}$/i.test(value||"")||!parts)return 0;const [r,g,b]=parts.map(part=>{const channel=parseInt(part,16)/255;return channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
const contrastRatio=(first,second)=>{const values=[colorLuminance(first),colorLuminance(second)].sort((a,b)=>b-a);return (values[0]+.05)/(values[1]+.05);};
const readableAccentText=(accent,preferred)=>preferred&&contrastRatio(preferred,accent)>=4.5?preferred:(contrastRatio("#111111",accent)>=contrastRatio("#ffffff",accent)?"#111111":"#ffffff");
const mixColor=(color,target,amount)=>"#"+[1,3,5].map(index=>Math.round(parseInt(color.slice(index,index+2),16)*(1-amount)+parseInt(target.slice(index,index+2),16)*amount).toString(16).padStart(2,"0")).join("");
const websitePalette=(id,label,values,recommended=false)=>{const background=values.background||values.canvas||"#ffffff",foreground=values.foreground||values.ink||"#172033",surface=values.surface||"#ffffff",accent=values.accent||"#334155",muted=values.muted||"#526176",border=values.border||"#d5dce7",category=colorLuminance(background)>.42?"light":"dark";return {id,label,category,background,surface,foreground,muted,accent,accentText:readableAccentText(accent,values.accentText||values.onAccent),border,hover:values.hover||mixColor(accent,category==="dark"?"#ffffff":"#000000",.1),status:APPEARANCE_STATUS,recommended};};
const GYM_PALETTE_DEFINITIONS=[
 {id:"midnight",label:"Midnight Performance",background:"#101114",foreground:"#f8fafc",accent:"#d9f43b",surface:"#24272d",muted:"#b5bac4",accentText:"#17191f",border:"#3b4049",recommended:true},
 {id:"power-red",label:"Power Red",background:"#171717",foreground:"#f5f5f5",accent:"#ff4d5a",surface:"#252525",muted:"#b8b8b8",accentText:"#111111",border:"#454545",recommended:true},
 {id:"ocean",label:"Ocean Strength",background:"#071d2b",foreground:"#f0fafa",accent:"#00b8a9",surface:"#123b50",muted:"#a8c4ca",accentText:"#071d2b",border:"#285267",recommended:true},
 {id:"royal",label:"Royal Energy",background:"#17132b",foreground:"#faf9ff",accent:"#a78bfa",surface:"#30245b",muted:"#c4b9e6",accentText:"#17132b",border:"#4a3b70"},
 {id:"clean",label:"Clean Fitness",background:"#f8fafc",foreground:"#172033",accent:"#2563eb",surface:"#ffffff",muted:"#526176",accentText:"#ffffff",border:"#d8e0eb",recommended:true},
 {id:"inferno",label:"Inferno",background:"#19110d",foreground:"#fff7ed",accent:"#f97316",surface:"#392017",muted:"#d2b9a8",accentText:"#19110d",border:"#573522"},
 {id:"electric-blue",label:"Electric Blue",background:"#0b1220",foreground:"#eff6ff",accent:"#38bdf8",surface:"#17263c",muted:"#a9bfd5",accentText:"#0b1220",border:"#30445e"},
 {id:"emerald",label:"Emerald Drive",background:"#071a16",foreground:"#ecfdf5",accent:"#34d399",surface:"#123329",muted:"#a8c9bb",accentText:"#071a16",border:"#285443"},
 {id:"violet",label:"Neon Violet",background:"#160d24",foreground:"#faf5ff",accent:"#c084fc",surface:"#2b1940",muted:"#c5b1d8",accentText:"#160d24",border:"#4b3563"},
 {id:"crimson",label:"Crimson Pro",background:"#1b1018",foreground:"#fff1f2",accent:"#fb7185",surface:"#35202b",muted:"#d0b2bd",accentText:"#1b1018",border:"#553442"},
 {id:"sandstone",label:"Sandstone",background:"#211b16",foreground:"#fffaf2",accent:"#e8b66a",surface:"#352b22",muted:"#c8b9a5",accentText:"#211b16",border:"#594632"},
 {id:"arctic",label:"Arctic Minimal",background:"#eef4f8",foreground:"#142536",accent:"#0e7490",surface:"#ffffff",muted:"#526879",accentText:"#eef4f8",border:"#cbd9e2",recommended:true},
 {id:"fresh",label:"Fresh Start",background:"#f7faf7",foreground:"#1f3328",accent:"#246b45",surface:"#ffffff",muted:"#52665a",accentText:"#ffffff",border:"#d5e4d8"},
 {id:"skyline",label:"Skyline Blue",background:"#f4f8ff",foreground:"#1c2e4a",accent:"#2457a6",surface:"#ffffff",muted:"#52647c",accentText:"#ffffff",border:"#d6e1f1"},
 {id:"warm-light",label:"Warm Light",background:"#fcf7ef",foreground:"#35291f",accent:"#87512e",surface:"#ffffff",muted:"#665447",accentText:"#ffffff",border:"#e8dccb"}
].map(item=>websitePalette(item.id,item.label,item,item.recommended));
const RENTAL_PALETTES=[
 websitePalette("River","River",{background:"#e8f2f5",foreground:"#164b5a",surface:"#ffffff",accent:"#176582",muted:"#496773",border:"#c9dee5",accentText:"#ffffff"},true),
 websitePalette("Sunset","Sunset",{background:"#fff0e5",foreground:"#713b27",surface:"#ffffff",accent:"#9a4c2b",muted:"#78534b",border:"#ecd4c3",accentText:"#ffffff"},true),
 websitePalette("Orchid","Orchid",{background:"#f2eafa",foreground:"#52366d",surface:"#ffffff",accent:"#68468d",muted:"#6b5a7c",border:"#dfd2ec",accentText:"#ffffff"},true)
];
export function guidedPalettes(packageId){
 if(packageId===GYM)return GYM_PALETTE_DEFINITIONS;
 if(packageId===RENTAL)return RENTAL_PALETTES;
 if(packageId===BIO)return ["rose","sage","cobalt"].map(id=>{const p=BIO_PALETTES[id];return websitePalette(id,p.label,{background:p.canvas,foreground:p.ink,surface:p.surface,muted:p.muted,accent:p.accent,accentText:p.onAccent,border:p.border},true);});
 if(packageId===SKILL)return ["sand","sage","academy"].map(id=>{const p=SKILL_PALETTES[id];return websitePalette(id,p.label,{background:p.canvas,foreground:p.ink,surface:p.surface,muted:p.muted,accent:p.accent,accentText:p.onAccent,hover:p.hover,border:p.border},true);});
 return [];
}
export function guidedCurrentPalette(packageId,doc){
 const stored=packageId===RENTAL?unique(doc,"identity")?.props?.palette:doc?.metadata?.theme?.preset;
 if(typeof stored==="string"&&stored)return stored;
 return packageId===RENTAL?"River":packageId===GYM?"midnight":packageId===BIO?"rose":packageId===SKILL?"academy":"";
}
export function applyGuidedPalette(packageId,doc,id){
 const palette=guidedPalettes(packageId).find(item=>item.id===id);
 if(!palette)throw new Error("This colour palette is not available for the selected website template.");
 if(packageId===GYM)return {...doc,metadata:{...doc.metadata,themeTokens:{...(doc.metadata?.themeTokens||{}),"gym.palette":id,"gym.background":palette.background,"gym.foreground":palette.foreground,"gym.accent":palette.accent,"gym.surface":palette.surface,"gym.muted":palette.muted,"gym.accentText":palette.accentText,"gym.border":palette.border,"gym.accentHover":palette.hover}}};
 if(packageId===RENTAL){const identity=unique(doc,"identity");if(!identity)throw new Error("The rental website identity section is unavailable.");const metadata={...doc.metadata,theme:{...(doc.metadata?.theme||{}),preset:id}};if(identity.props?.palette===id&&doc.metadata?.theme?.preset===id)return doc;return {...doc,sections:doc.sections.map(s=>s===identity?{...s,props:{...s.props,palette:id}}:s),metadata};}
 if(doc?.metadata?.theme?.preset===id)return doc;
 return packageId===BIO?applyBioDesign(doc,{palette:id}):applySkillPalette(doc,id);
}

export function canReopenGuidedStudio({flowEnabled,bioCustomizing,flowPreview,introOpen,tourStep,flowConflict}){
 return Boolean(flowEnabled&&!bioCustomizing&&!flowPreview&&!introOpen&&!tourStep&&!flowConflict);
}

// Leaving setup stays inside Creative Studio; it must never require a successful
// network write. The editor retains the dirty document and shows save errors.
export async function finishGuidedSetup({dirty,invalid,save,openEditor}){
 if(dirty&&!invalid)await save();
 openEditor();
}
