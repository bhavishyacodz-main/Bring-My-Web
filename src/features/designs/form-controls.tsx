"use client";
import {useState} from "react";
import type {FormField, StudioForm} from "./forms";
import {formFieldTypes} from "./forms";

export function StudioFormControls({forms,change}:{forms:StudioForm[];change:(forms:StudioForm[])=>void}){
  const [selected,setSelected]=useState(forms[0]?.id??"");
  const form=forms.find(item=>item.id===selected)??forms[0];
  if(!form)return null;
  const update=(patch:Partial<StudioForm>)=>change(forms.map(item=>item.id===form.id?{...item,...patch}:item));
  const updateField=(id:string,edit:(field:FormField)=>FormField)=>update({fields:form.fields.map(item=>item.id===id?edit(item):item)});
  return <div className="bm-fields">
    {forms.length>1&&<label>Choose a form<select value={form.id} onChange={e=>setSelected(e.target.value)}>{forms.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
    <label>Form title<input value={form.title} maxLength={60} onChange={e=>{if(e.target.value.trim())update({title:e.target.value})}}/></label>
    <label>Submit button<input value={form.submitLabel??"Send response"} maxLength={32} onChange={e=>{if(e.target.value.trim())update({submitLabel:e.target.value})}}/></label>
    <details className="bm-text-group"><summary>Questions ({form.fields.length})</summary>{form.fields.map(field=><details className="bm-text-group" key={field.id}>
      <summary>{field.label}</summary>
      <label>Question<input value={field.label} maxLength={60} onChange={e=>{if(e.target.value.trim())updateField(field.id,item=>({...item,label:e.target.value}))}}/></label>
      <label>Answer type<select value={field.type} onChange={e=>{
        const type=e.target.value as FormField["type"];
        updateField(field.id,item=>({id:item.id,label:item.label,required:item.required,type,...(type==="radio"||type==="select"?{choices:item.choices??["Option 1","Option 2"]}:{})}));
      }}>{formFieldTypes.map(type=><option key={type} value={type}>{type==="textarea"?"Long text":type==="radio"?"Single choice":type==="select"?"Dropdown":type[0].toUpperCase()+type.slice(1)}</option>)}</select></label>
      {field.choices?.map((choice,index)=><label key={index}>Option {index+1}<input value={choice} maxLength={60} onChange={e=>{
        const value=e.target.value;
        if(value.trim()&&!field.choices?.some((c,i)=>i!==index&&c===value))updateField(field.id,item=>({...item,choices:item.choices?.map((c,i)=>i===index?value:c)}));
      }}/></label>)}
      {field.choices&&field.choices.length<12&&<button type="button" onClick={()=>{
        let n=field.choices!.length+1;while(field.choices!.includes("Option "+n))n++;
        updateField(field.id,item=>({...item,choices:[...item.choices!,"Option "+n]}));
      }}>Add option</button>}
      {field.choices&&field.choices.length>2&&<button type="button" onClick={()=>updateField(field.id,item=>({...item,choices:item.choices!.slice(0,-1)}))}>Remove last option</button>}
      <label><input type="checkbox" checked={field.required} onChange={e=>updateField(field.id,item=>({...item,required:e.target.checked}))}/> Required</label>
      <button type="button" onClick={()=>update({fields:form.fields.filter(item=>item.id!==field.id)})}>Remove question</button>
    </details>)}
    {form.fields.length<8&&<button type="button" onClick={()=>{
      let n=form.fields.length+1;while(form.fields.some(item=>item.id==="question-"+n))n++;
      update({fields:[...form.fields,{id:"question-"+n,label:"New question",type:"text",required:false}]});
    }}>Add question</button>}</details>
    <small>Responses go to your private site dashboard, with the form name included.</small>
  </div>;
}
