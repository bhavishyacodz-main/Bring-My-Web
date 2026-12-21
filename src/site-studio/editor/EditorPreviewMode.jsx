import React from "react";
import {Images,FileText,Eye} from "lucide-react";


export default function EditorPreviewMode({sample,onChange,disabled=false}){
 return <div className="ss-preview-mode">
  <div className="ss-preview-mode__label"><Eye size={16} aria-hidden="true"/><span><strong>Preview mode</strong><small>{sample?"Example images · not saved":"Actual draft content"}</small></span></div>
  <div className="ss-preview-mode__switch" role="group" aria-label="Preview mode">
   <button type="button" aria-pressed={!sample} disabled={disabled} onClick={()=>onChange(false)}><FileText size={15} aria-hidden="true"/>Your draft</button>
   <button type="button" className="ss-preview-mode__sample" aria-pressed={sample} disabled={disabled} onClick={()=>onChange(true)}><Images size={15} aria-hidden="true"/>Sample images</button>
  </div>
 </div>;
}
