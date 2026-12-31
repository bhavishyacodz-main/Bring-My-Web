export const formFieldTypes = ["text","textarea","email","date","number","select","radio","checkbox"] as const;
export type FormField = {id:string;label:string;type:typeof formFieldTypes[number];required:boolean;choices?:string[]};
export type StudioForm = {id:string;title:string;submitLabel?:string;fields:FormField[]};
const identifier=/^[a-z][a-z0-9-]{0,39}$/;
const plain=(value:unknown,max:number):value is string => typeof value==="string" && !!value.trim() && value.length<=max && !/[<>\x00-\x1f\x7f]/.test(value);
function check(ok:unknown,message:string):asserts ok {if(!ok)throw Error(message);}
function shape(value:unknown,keys:string[]):value is Record<string,unknown>{
  return !!value && typeof value==="object" && !Array.isArray(value) && Object.keys(value).every(key=>keys.includes(key));
}
export function validateStudioForms(value:unknown):asserts value is StudioForm[]{
  check(Array.isArray(value)&&value.length>=1&&value.length<=3,"Use 1–3 named forms per website.");
  const ids=new Set<string>();
  for(const form of value){
    check(shape(form,["id","title","submitLabel","fields"]),"Invalid form configuration.");
    check(typeof form.id==="string"&&identifier.test(form.id)&&!ids.has(form.id),"Form IDs must be unique lowercase names.");
    ids.add(form.id);
    check(plain(form.title,60)&&(form.submitLabel===undefined||plain(form.submitLabel,32)),"Provide a form title and short button label.");
    check(Array.isArray(form.fields)&&form.fields.length<=8,"Use up to eight custom questions per form.");
    const fields=new Set<string>();
    for(const field of form.fields){
      check(shape(field,["id","label","type","required","choices"]),"Invalid form field.");
      check(typeof field.id==="string"&&identifier.test(field.id)&&!fields.has(field.id),"Use unique field IDs within each form.");
      fields.add(field.id);
      check(plain(field.label,60)&&typeof field.required==="boolean"&&formFieldTypes.includes(field.type as FormField["type"]),"Invalid field label, required flag or type.");
      if(field.type==="radio"||field.type==="select"){
        check(Array.isArray(field.choices)&&field.choices.length>=2&&field.choices.length<=12&&field.choices.every(c=>plain(c,60))&&new Set(field.choices).size===field.choices.length,"Supply 2–12 unique choices.");
      }else check(field.choices===undefined,"Only select and radio fields can have choices.");
    }
  }
}
export function studioFormMessage(form:StudioForm, answers:unknown):string {
  check(shape(answers,form.fields.map(f=>f.id)),"Unexpected answer fields.");
  const lines=form.fields.map(field=>{
    const raw=Object.hasOwn(answers,field.id)?answers[field.id]:"";
    check(typeof raw==="string" && raw.length<=(field.type==="textarea"?320:180) && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(raw),"Invalid answer for "+field.label);
    const value=raw.trim();
    if(field.type==="checkbox"){
      check(value===""||value==="yes","Invalid checkbox answer.");
      check(!field.required||value==="yes","Complete "+field.label);
      return field.label+": "+(value==="yes"?"Yes":"No");
    }
    if(!value){check(!field.required,"Complete "+field.label);return field.label+": —";}
    if(field.type==="radio"||field.type==="select")check(field.choices?.includes(value),"Choose an option for "+field.label);
    if(field.type==="email")check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),"Invalid email for "+field.label);
    if(field.type==="number")check(/^-?\d+(?:\.\d+)?$/.test(value)&&Number.isFinite(Number(value)),"Invalid number for "+field.label);
    if(field.type==="date")check(/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value,"Invalid date for "+field.label);
    return field.label+": "+value.replace(/\r?\n/g," ");
  });
  return "[Form: "+form.id+"] "+form.title+(lines.length?"\n"+lines.join("\n"):"");
}
