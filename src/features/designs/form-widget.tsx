"use client";
import {useState} from "react";
import {studioFormMessage,type StudioForm} from "./forms";
export function StudioFormWidget({form,send}:{form:StudioForm;send?:(payload:Record<string,unknown>)=>Promise<unknown>}){
  const [status,setStatus]=useState("");
  const [done,setDone]=useState(false);
  return <form onSubmit={async event=>{
    event.preventDefault();
    if(status==="Sending…"||done)return;
    const data=new FormData(event.currentTarget);
    const answers=Object.fromEntries(form.fields.map(field=>[field.id,String(data.get("field-"+field.id)??"")]));
    try{
      studioFormMessage(form,answers);
      if(!send){setStatus("Preview only. No response was sent.");setDone(true);return;}
      setStatus("Sending…");
      await send({name:String(data.get("name")??""),phone:String(data.get("phone")??""),email:String(data.get("email")??""),consent:data.get("consent")==="yes",message:"",formId:form.id,answers});
      setStatus("Response received.");setDone(true);
    }catch(error){setStatus(error instanceof Error?error.message:"Could not submit. Try again.");}
  }}>
    <h2>{form.title}</h2>
    {!done&&<>
      <label>Your name<input name="name" required maxLength={100} autoComplete="name"/></label>
      <label>Phone number<input name="phone" type="tel" pattern="[0-9]{8,15}" required autoComplete="tel" placeholder="8–15 digits"/></label>
      <label>Email (optional)<input name="email" type="email" maxLength={254} autoComplete="email"/></label>
      {form.fields.map(field=>{
        const name="field-"+field.id;
        const label=field.label+(field.required?"":" (optional)");
        if(field.type==="radio")return <fieldset key={field.id}><legend>{label}</legend>{field.choices?.map(choice=><label key={choice}><input type="radio" name={name} value={choice} required={field.required}/>{choice}</label>)}</fieldset>;
        return <label key={field.id}>{label}{field.type==="select"?<select name={name} required={field.required}><option value="">Choose…</option>{field.choices?.map(choice=><option key={choice}>{choice}</option>)}</select>:field.type==="textarea"?<textarea name={name} rows={3} required={field.required} maxLength={320}/>:field.type==="checkbox"?<input type="checkbox" name={name} value="yes" required={field.required}/>:<input name={name} type={field.type} required={field.required} maxLength={180} step={field.type==="number"?"any":undefined}/>}</label>;
      })}
      <label><input name="consent" type="checkbox" value="yes" required/> I agree to share these details with the site owner for this request.</label>
      <button disabled={status==="Sending…"}>{send?(form.submitLabel||"Send response"):"Test response"}</button>
    </>}
    <p role="status">{status}</p>
  </form>;
}
