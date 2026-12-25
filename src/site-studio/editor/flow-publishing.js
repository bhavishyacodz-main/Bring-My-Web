import {sampleReview} from "../packages/editor-content-review.js";
import {getSmartStartSteps} from "./smart-start.js";
import {getTemplatePackage} from "@/features/templates/template-registry";
export function publishReview({packageId,document,savedDocument=document,assetUrls={},saveFailed=false,definitions,membershipPlans=/** @type {Array<{id:string,name:string,duration_months:number,price_inr:number}>} */ ([]),issues=[],online=true,conflict=false,busy=false}){
 const blocking=issues.map(issue=>{
  const path=typeof issue.path==="string"?issue.path:"$";
  const code=typeof issue.code==="string"?issue.code:"validation_error";
  const match=/^\$?\.?sections\[(\d+)\]/.exec(path);
  const section=match?document?.sections?.[Number(match[1])]:undefined;
  const fieldPath=path.replace(/^\$?\.?sections\[\d+\]\.?/,"");
  return {id:"validation:"+code+":"+path,code,label:typeof issue.message==="string"?issue.message:"This field needs attention.",path,fieldPath,sectionId:section?.id,target:section?.type};
 });
 if(!online)blocking.push({id:"offline",label:"Reconnect to the internet before continuing."});
 if(conflict)blocking.push({id:"conflict",label:"Review the newer saved draft before continuing."});
 const suggestions=[];
 const template=getTemplatePackage(packageId);
 if(template?.manifest.publicationStatus==="published"){
  const steps=getSmartStartSteps(packageId,document,definitions,{savedDocument,assetUrls,membershipPlans,saveFailed});
  if(steps.some((step)=>step.status==="unsaved"||step.status==="error"))blocking.push({id:"unsaved-setup",label:"Save your latest website changes before publishing."});
  for(const step of steps.filter(s=>!s.draftComplete&&s.id!=="sample"))suggestions.push({id:step.id,label:step.label,detail:step.detail,target:step.target});
  for(const item of sampleReview(packageId,document))if(item.copy||item.images)suggestions.push({id:"sample-"+item.id,label:"Review starter content",detail:"Check example text or images in "+item.type.replace(/_/g," ")+". Keep appropriate content if you wish.",target:item.type});
 }
 return {blocking,suggestions,canContinue:!busy&&!blocking.length};
}
// Compare with the original editor session only, not a presumed live version.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function sessionChangeSummary(initial,current){
 if(!initial||!current)return [];
 const changes=[];
 const a=initial.sections||[],b=current.sections||[];
 if(!same(a.map(s=>[s.id,s.type,s.enabled]),b.map(s=>[s.id,s.type,s.enabled])))changes.push("Section order or visibility");
 const stripLayout=s=>{const props={...(s.props||{})};delete props.layoutVariant;return props;};
 if(!same(initial.metadata,current.metadata)||!same(a.map(s=>[s.id,s.props?.layoutVariant]),b.map(s=>[s.id,s.props?.layoutVariant])))changes.push("Design or website settings");
 if(!same(a.map(s=>[s.id,stripLayout(s)]),b.map(s=>[s.id,stripLayout(s)])))changes.push("Section content, images or item details");
 if(!same(initial.site,current.site)||!same(initial.registration,current.registration))changes.push("Website information");
 return changes;
}
