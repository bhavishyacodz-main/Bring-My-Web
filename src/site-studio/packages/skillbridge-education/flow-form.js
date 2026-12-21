import {buildDimwEnquiryPayload,getDimwEnquiryContactVisibility} from "../dimw-universal-business/enquiry-submission.js";
import {validateEnquiryContact} from "../../renderer/enquiry-validation.js";
export const SKILL_FORM_PACKAGE="tpl_skillbridge_education_v1";
export function getSkillFormFields(props={}){
 const {showEmail,showPhone}=getDimwEnquiryContactVisibility(props);
 return [{key:"name",visible:true,required:true},{key:"email",visible:showEmail,required:showEmail&&!showPhone},{key:"phone",visible:showPhone,required:showPhone&&!showEmail},{key:"message",visible:true,required:true}];
}
export function skillFormPayload(values,props){
 const fields=getSkillFormFields(props);
 const input=Object.fromEntries(fields.map(f=>[f.key,f.visible?String(values?.[f.key]||"").trim():""]));
 if(!input.name||input.name.length>100)throw new TypeError("Please enter your name (up to 100 characters).");
 if(!input.message||input.message.length>4000)throw new TypeError("Please enter a message (up to 4000 characters).");
 const error=validateEnquiryContact(input);if(error)throw new TypeError(error);
 if(input.email&&(input.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)))throw new TypeError("Please enter a valid email address.");
 return buildDimwEnquiryPayload(input);
}
export function updateSkillForm(doc,manifest,key,value){
 if(manifest?.packageId!==SKILL_FORM_PACKAGE||!Array.isArray(doc?.sections))return doc;
 const matches=doc.sections.filter(s=>s.type==="enquiry_form");
 const section=matches.length===1?matches[0]:null;
 const schema=manifest.sections?.find(s=>s.type==="enquiry_form")?.propsSchema?.properties;
 if(!section||!schema||!Object.hasOwn(schema,key)||["nameRequired","messageRequired"].includes(key))return doc;
 const spec=schema[key];
 if(spec.type==="boolean"&&typeof value!=="boolean")return doc;
 if(spec.type==="string"&&(typeof value!=="string"||value.length>spec.maxLength||(spec.enum&&!spec.enum.includes(value))))return doc;
 if(!["string","boolean"].includes(spec.type))return doc;
 const props={...section.props,[key]:value};
 if((key==="showEmail"||key==="showPhone")&&!props.showEmail&&!props.showPhone)return doc;
 if(section.props[key]===value)return doc;
 return {...doc,sections:doc.sections.map(s=>s===section?{...s,props}:s)};
}
