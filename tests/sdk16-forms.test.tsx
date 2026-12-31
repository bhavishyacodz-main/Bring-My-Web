import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {parsePackage,seed,snapshot} from "@/features/designs/package";
import {studioFormMessage} from "@/features/designs/forms";
import {InstantPage} from "@/features/templates/instant/page";
import {designFor,instantPackage} from "@/features/templates/instant/model";
import {validateTemplateDocument} from "@/features/templates/validate-template-document";
import menu from "@/features/designs/menu.json";

export const forms = [
 {id:"cake",title:"Custom cake inquiry",fields:[{id:"size",label:"Size",type:"radio",required:true,choices:["500g","1kg"]},{id:"notes",label:"Notes",type:"textarea",required:false},{id:"eggless",label:"Eggless",type:"checkbox",required:false}]},
 {id:"feedback",title:"Bakery feedback",fields:[{id:"rating",label:"Rating",type:"number",required:true}]},
 {id:"event",title:"Event catering",fields:[{id:"date",label:"Event date",type:"date",required:true}]},
];
const slot=(id:string)=>({tag:"registration",formId:id});
export const input={...menu,version:2,forms,layout:{tag:"div",children:[{tag:"h1",text:"Bakery"},{tag:"menu"},slot("cake"),slot("feedback")]},pages:[{slug:"events",title:"Events",layout:{tag:"div",children:[{tag:"h1",text:"Events"},slot("event")]}}]};
it("preserves a menu and three named form modules across independent pages",()=>{
 const spec=parsePackage(input);
 const doc=seed(spec);
 const design=designFor(spec.base)!;
 expect(validateTemplateDocument(doc,instantPackage(design)).valid).toBe(true);
 expect(snapshot(doc,spec.base)?.forms).toEqual(forms);
 const html=renderToStaticMarkup(<InstantPage design={design} doc={doc}/>);
 expect(html).toContain("Custom cake inquiry");
 expect(html).toContain("Bakery feedback");
 expect(html).toContain('type="radio"');
 expect(html).toContain("<textarea");
 expect(html).not.toContain("Event catering");
 expect(renderToStaticMarkup(<InstantPage design={design} doc={doc} page="events"/>)).toContain("Event catering");
});
it("rejects missing, repeated, unknown and unconfigured form slots",()=>{
 for(const children of [[{tag:"h1",text:"Bakery"},{tag:"menu"},slot("cake")],[{tag:"h1",text:"Bakery"},{tag:"menu"},slot("cake"),slot("cake")],[{tag:"h1",text:"Bakery"},{tag:"menu"},slot("unknown"),slot("feedback")]]) expect(()=>parsePackage({...input,layout:{tag:"div",children}})).toThrow();
 expect(()=>parsePackage({...input,forms:undefined})).toThrow();
 expect(()=>parsePackage({...input,forms:[...forms,forms[0]]})).toThrow();
});
it("validates answers against the server-defined fields",()=>{
 const spec=parsePackage(input);
 const form=spec.forms![0];
 expect(studioFormMessage(form,{size:"1kg",notes:"Birthday",eggless:"yes"})).toBe("[Form: cake] Custom cake inquiry\nSize: 1kg\nNotes: Birthday\nEggless: Yes");
 for(const answers of [{},{size:"5kg"},{size:"1kg",other:"wrong"},{size:"1kg",eggless:"no"}])expect(()=>studioFormMessage(form,answers)).toThrow();
 expect(()=>studioFormMessage(spec.forms![2],{date:"2027-02-30"})).toThrow();
 expect(()=>studioFormMessage(spec.forms![1],{rating:"Infinity"})).toThrow();
});
