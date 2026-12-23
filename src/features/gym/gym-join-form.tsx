"use client";
import { useState } from "react";
import type { FormEvent } from "react";
import "./gym-join.css";
export function GymJoinForm({siteId,gymName,location}:{siteId:string;gymName:string;location:string}) {
  const [fields,setFields]=useState({name:"",whatsapp:"",email:"",location:""});
  const [consent,setConsent]=useState(false); const [busy,setBusy]=useState(false); const [message,setMessage]=useState(""); const [error,setError]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setMessage("");
    try {
      const response=await fetch("/api/gym/"+encodeURIComponent(siteId)+"/join",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...fields,whatsappConsent:consent})});
      const result=await response.json() as {ok?:boolean;error?:string};
      if(!response.ok || result.ok !== true) throw new Error(result.error??"Your registration could not be confirmed. Please retry or contact the gym before submitting again.");
      setMessage("Your details have been sent to "+gymName+". The gym team will contact you about membership and payment.");
      setFields({name:"",whatsapp:"",email:"",location:""});setConsent(false);
    } catch(cause) {setError(cause instanceof Error?cause.message:"Registration could not be submitted.");}
    finally {setBusy(false);}
  }
  return <main className="gym-join-shell"><header><span className="gym-brand-mark">B</span><span>Membership registration</span></header>
    <section className="gym-join-card"><p className="gym-eyebrow">JOIN {gymName.toUpperCase()}</p><h1>Start your fitness journey.</h1><p>{location}</p>
      <p>Share your details. The gym team will help you choose a membership and confirm payment.</p>
      {message?<p className="gym-alert gym-alert--success" role="status">{message}</p>:null}
      {error?<p className="gym-alert gym-alert--error" role="alert">{error}</p>:null}
      <form className="gym-form" onSubmit={submit}>
        <label>Full name<input required minLength={2} maxLength={100} autoComplete="name" value={fields.name} onChange={e=>setFields({...fields,name:e.target.value})}/></label>
        <label>WhatsApp number<input required type="tel" autoComplete="tel" placeholder="+919876543210" value={fields.whatsapp} onChange={e=>setFields({...fields,whatsapp:e.target.value})}/></label>
        <label>Email<input required type="email" autoComplete="email" value={fields.email} onChange={e=>setFields({...fields,email:e.target.value})}/></label>
        <label>Location<input required maxLength={160} autoComplete="address-level2" value={fields.location} onChange={e=>setFields({...fields,location:e.target.value})}/></label>
        <label className="gym-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I agree that {gymName} may contact me on WhatsApp about my membership and renewals (optional).</label>
        <button className="gym-button gym-button--primary" type="submit" disabled={busy}>{busy?"Submitting…":"Submit details"}</button>
      </form><p className="gym-join-note">No account or password is needed. Your membership starts only after the gym confirms payment.</p>
    </section></main>;
}
