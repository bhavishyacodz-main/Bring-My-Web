"use client";
import { useState } from "react";
import type { FormEvent } from "react";
import "./gym-join.css";
export function GymJoinForm({siteId,gymName,location}:{siteId:string;gymName:string;location:string}) {
  const [fields,setFields]=useState({name:"",whatsapp:"",email:"",location:""});
  const [countryCode,setCountryCode]=useState("+91");
  const countryCodes=[
    ["India (+91)","+91"],["United States / Canada (+1)","+1"],["United Kingdom (+44)","+44"],
    ["Australia (+61)","+61"],["New Zealand (+64)","+64"],["United Arab Emirates (+971)","+971"],
    ["Saudi Arabia (+966)","+966"],["Singapore (+65)","+65"],["Malaysia (+60)","+60"],
    ["Indonesia (+62)","+62"],["Philippines (+63)","+63"],["Bangladesh (+880)","+880"],
    ["Nepal (+977)","+977"],["Pakistan (+92)","+92"],["Sri Lanka (+94)","+94"],
    ["Germany (+49)","+49"],["France (+33)","+33"],["Italy (+39)","+39"],["Spain (+34)","+34"],
    ["Japan (+81)","+81"],["South Korea (+82)","+82"],["South Africa (+27)","+27"],
    ["Brazil (+55)","+55"],["Mexico (+52)","+52"],["Nigeria (+234)","+234"],["Kenya (+254)","+254"],
  ];
  const [consent,setConsent]=useState(false); const [busy,setBusy]=useState(false); const [message,setMessage]=useState(""); const [error,setError]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setMessage("");
    try {
      const response=await fetch("/api/gym/"+encodeURIComponent(siteId)+"/join",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...fields,whatsapp:countryCode+fields.whatsapp.replace(/\D/g,""),whatsappConsent:consent})});
      const result=await response.json() as {ok?:boolean;error?:string};
      if(!response.ok || result.ok !== true) throw new Error(result.error??"Your registration could not be confirmed. Please retry or contact the gym before submitting again.");
      setMessage("Your details have been sent to "+gymName+". The gym team will contact you about membership and payment.");
      setFields({name:"",whatsapp:"",email:"",location:""});setCountryCode("+91");setConsent(false);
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
        <label>WhatsApp country code<select value={countryCode} onChange={e=>setCountryCode(e.target.value)}>{countryCodes.map(([label,value])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label>WhatsApp number<input required type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="9876543210" value={fields.whatsapp} onChange={e=>setFields({...fields,whatsapp:e.target.value.replace(/\D/g,"")})}/></label>
        <label>Email<input required type="email" autoComplete="email" value={fields.email} onChange={e=>setFields({...fields,email:e.target.value})}/></label>
        <label>Location<input required maxLength={160} autoComplete="address-level2" value={fields.location} onChange={e=>setFields({...fields,location:e.target.value})}/></label>
        <label className="gym-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I agree that {gymName} may contact me on WhatsApp about my membership and renewals (optional).</label>
        <button className="gym-button gym-button--primary" type="submit" disabled={busy}>{busy?"Submitting…":"Submit details"}</button>
      </form><p className="gym-join-note">No account or password is needed. Your membership starts only after the gym confirms payment.</p>
    </section></main>;
}
