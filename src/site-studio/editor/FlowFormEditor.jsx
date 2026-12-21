import React,{useState} from "react";
import {getSkillFormFields,updateSkillForm} from "../packages/skillbridge-education/flow-form.js";

export default function FlowFormEditor({document,manifest,setDocument,busy}){
 const [tab,setTab]=useState("Fields"),[expanded,setExpanded]=useState("");
 const section=document.sections.find(s=>s.type==="enquiry_form"),schema=manifest.sections.find(s=>s.type==="enquiry_form")?.propsSchema?.properties;
 if(!section||!schema)return null;
 const p=section.props,fields=getSkillFormFields(p);
 const change=(key,value)=>{if(!busy)setDocument(current=>updateSkillForm(current,manifest,key,value));};
 const text=(key,label,multi=false)=>{const common={value:p[key]||"",maxLength:schema[key].maxLength,disabled:busy,onChange:e=>change(key,e.target.value)};return <label key={key}>{label}{multi?<textarea rows={3} {...common}/>:<input type="text" {...common}/>}</label>;};
 const names={name:"Name",email:"Email",phone:"Phone",message:"Message"};
 const legacy=!p.showEmail&&!p.showPhone||p.nameRequired!==true||p.messageRequired!==true;
 return <div className={"flow-form-editor"+(manifest.packageId==="tpl_skillbridge_education_v1"?" skillbridge-form-editor":"")}>
 <div className="flow-form-tabs" role="group" aria-label="Form editing tools">{["Fields","Design","Settings"].map(t=><button key={t} type="button" aria-pressed={t===tab} onClick={()=>setTab(t)}>{t}</button>)}</div>
 {legacy&&<p className="easy-editing__note">Older form settings are protected: name and message are required, and at least one contact method is shown.</p>}
 {tab==="Fields"?<><p className="easy-editing__note">Choose the contact methods visitors can use. Name and message are required by the existing enquiry system.</p>{fields.map(f=>{
 const visibilityKey=f.key==="email"?"showEmail":f.key==="phone"?"showPhone":null;
 const other=fields.find(x=>x.key===(f.key==="email"?"phone":"email"));
 return <div className="flow-form-field" key={f.key}><div className="flow-form-field-head"><label><input type="checkbox" checked={f.visible} disabled={busy||!visibilityKey||(f.visible&&!other?.visible)} onChange={event=>change(visibilityKey,event.target.checked)}/><span>{p[f.key+"Label"]||names[f.key]}<small>{!f.visible?"Hidden":f.required?"Required":"Optional · email or phone needed"}</small></span></label><button type="button" aria-expanded={expanded===f.key} onClick={()=>setExpanded(expanded===f.key?"":f.key)}>Edit</button></div>{expanded===f.key&&<div className="flow-form-field-detail">{text(f.key+"Label","Field label")}{text(f.key+"Placeholder","Placeholder")}</div>}</div>;
 })}<small>Use the message field for course preferences, batch, or other information. Separate custom fields are not supported by the current submission system.</small></>:tab==="Design"?<><p className="easy-editing__note">Changes appear in your website preview. Form data and previous enquiries stay unchanged.</p><label>Appearance</label><div className="flow-form-styles">{schema.formStyle.enum.map(style=><button type="button" key={style} disabled={busy} aria-pressed={p.formStyle===style} onClick={()=>change("formStyle",style)}><span className={"flow-form-swatch flow-form-swatch-"+style}><i/><i/><b/></span>{style}</button>)}</div><label>Layout<select value={p.layoutVariant} disabled={busy} onChange={event=>change("layoutVariant",event.target.value)}>{schema.layoutVariant.enum.map(v=><option key={v} value={v}>{v.replace(/-/g," ")}</option>)}</select></label></>:<>{text("title","Form title")}{text("description","Introduction",true)}{text("submitButtonLabel","Submit button")}{text("successMessage","Success message",true)}<p className="easy-editing__note">Find previous enquiries in My Websites → Manage website → Enquiries. Editing the form does not change past responses.</p></>}
 <p className="easy-editing__note">Preview does not send enquiries. Save changes stores your draft; publish separately.</p>
 </div>;
}
