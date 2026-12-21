/* eslint @next/next/no-img-element: "off" -- dynamic user-upload and preview URLs require native img rendering. */
import React,{useEffect,useRef,useState} from "react";
import BioDesignPicker from "./BioDesignPicker.jsx";
import {changeBioProducts,newBioProduct,updateBioSection} from "./business-document.js";
import {whatsappLink} from "./whatsapp.js";
import "./business-dashboard.css";

export default function BioBusinessDashboard({initialDocument,initialAssetUrls,onSave,onPublish,onUploadImage,onEdit,onExit,onDirtyChange,onOpenEnquiries,enquiryCount}) {
  const [doc,setDoc]=useState(initialDocument);
  const [baseline,setBaseline]=useState(initialDocument);
  const [urls,setUrls]=useState(initialAssetUrls);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const lock=useRef(false);
  const dirty=doc!==baseline;
  useEffect(()=>{if(!dirty)return;const warn=event=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty]);
  useEffect(()=>{onDirtyChange(dirty);},[dirty,onDirtyChange]);
  const products=doc.sections.find(s=>s.type==="products");
  const contact=doc.sections.find(s=>s.type==="contact_info");
  const items=products?.props.items||[];
  const change=(fn)=>{setNotice("");setError("");setDoc(fn);};
  const edit=(id,field,value)=>change(d=>changeBioProducts(d,rows=>rows.map(row=>row.id===id?{...row,[field]:value}:row)));
  const run=async(fn)=>{if(lock.current)return;lock.current=true;setBusy(true);setError("");setNotice("");try{await fn();}catch(e){setError(e.message||"Could not complete this action.");}finally{lock.current=false;setBusy(false);}};
  const save=publish=>run(async()=>{const saved=await onSave(doc);setDoc(saved.document);setBaseline(saved.document);onDirtyChange(false);setNotice("Saved. Publish to update your public website.");if(publish)await onPublish(saved);});
  const upload=(id,file)=>run(async()=>{const result=await onUploadImage(file);setUrls(u=>({...u,[result.assetId]:result.publicUrl}));edit(id,"assetId",result.assetId);});
  return <main className="bio-business"><header><button type="button" disabled={busy} onClick={onExit}>← My Sites</button><strong>BioStudio</strong><button type="button" disabled={busy} onClick={onEdit}>Edit website</button></header>
    <h1>Manage your shop</h1><p>Update products and WhatsApp without changing your website design.</p>
    <BioDesignPicker document={doc} assetUrls={urls} disabled={busy} onChange={change}/><section><h2>Enquiries</h2><p>{Number.isInteger(enquiryCount)?enquiryCount+" recorded enquiries and responses":"Enquiry count unavailable"}</p><button type="button" disabled={busy||!onOpenEnquiries||dirty} onClick={onOpenEnquiries}>Open inbox</button>{dirty&&<p>Save changes before opening the inbox.</p>}<p>WhatsApp conversations are not recorded here. Website enquiry capture requires release approval.</p></section><section><h2>WhatsApp</h2>{contact?<><label>Business WhatsApp number<input type="tel" maxLength={40} disabled={busy} value={contact.props.whatsapp||""} onChange={e=>{const value=e.target.value;change(d=>updateBioSection(d,"contact_info",p=>({...p,whatsapp:value})));}}/></label><p>{whatsappLink(contact.props.whatsapp)?"Number format accepted. Test the link on your phone.":"Enter your number with country code."}</p>{whatsappLink(contact.props.whatsapp)&&<a href={whatsappLink(contact.props.whatsapp)} target="_blank" rel="noopener noreferrer">Test WhatsApp</a>}</>:<p>Restore the contact section in Easy Editing.</p>}</section>
    <section><h2>Products ({items.length}/30)</h2>{!products?<p>Restore the products section in Easy Editing.</p>:<><button type="button" disabled={busy||items.length>=30} onClick={()=>{const id="product_"+crypto.randomUUID().replace(/-/g,"").slice(0,30);change(d=>changeBioProducts(d,rows=>[...rows,newBioProduct(id)]));}}>+ Add product</button>{products.enabled===false&&<p>The products section is hidden. Enable it in Easy Editing to show your products.</p>}
    {items.map(item=><article key={item.id}>{urls[item.assetId]&&<img src={urls[item.assetId]} alt={item.altText||item.title||""}/>}<label>Product photo<input type="file" accept="image/*" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void upload(item.id,file);}}/></label>{item.assetId&&<button type="button" disabled={busy} onClick={()=>edit(item.id,"assetId","")}>Remove photo</button>}
    {["title","price","description"].map(field=><label key={field}>{({title:"Product name",price:"Price",description:"Description"})[field]}{field==="description"?<textarea maxLength={2000} disabled={busy} value={item[field]||""} onChange={e=>edit(item.id,field,e.target.value)}/>:<input maxLength={2000} disabled={busy} value={item[field]||""} onChange={e=>edit(item.id,field,e.target.value)}/>}</label>)}<button type="button" disabled={busy} onClick={()=>{if(window.confirm("Remove this product from your draft?"))change(d=>changeBioProducts(d,rows=>rows.filter(r=>r.id!==item.id)));}}>Remove product</button></article>)}</>}</section>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<footer><button type="button" disabled={busy||!dirty} onClick={()=>void save(false)}>Save changes</button><button type="button" disabled={busy} onClick={()=>void save(true)}>Save &amp; publish</button></footer>
  </main>;
}
