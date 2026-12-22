import React,{useRef,useState} from "react";
import {buildBioEnquiry} from "./enquiry.js";
export default function BioEnquiryForm({onSubmitEnquiry}) {
  const lock=useRef(false);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
  async function submit(event){
    event.preventDefault();
    if(lock.current)return;
    const form=event.currentTarget;
    lock.current=true;setBusy(true);setNotice("");setError("");
    try{
      const values=Object.fromEntries(new FormData(form));
      await onSubmitEnquiry(buildBioEnquiry(values));
      form.reset();setNotice("Your enquiry has been received.");
    }catch{setError("Could not send your enquiry. Check your details and try again.");}
    finally{lock.current=false;setBusy(false);}
  }
  return <form onSubmit={submit} className="bio-enquiry"><h3>Send an enquiry</h3><p>Your details will be sent to this business so it can reply. Do not include sensitive or payment information.</p>
    <label>Your name<input name="name" required maxLength={100} disabled={busy}/></label>
    <label>Email (optional)<input name="email" type="email" maxLength={254} disabled={busy}/></label>
    <label>Phone (optional)<input name="phone" type="tel" minLength={7} maxLength={30} disabled={busy}/></label>
    <label>Product or question<textarea name="message" required maxLength={4000} disabled={busy}/></label>
    <p>Provide an email or phone number so the business can contact you.</p>
    <button type="submit" className="bio-button" disabled={busy}>{busy?"Sending…":"Send enquiry"}</button>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </form>;
}
