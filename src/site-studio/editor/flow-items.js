import {addSimpleEditorCollectionItem,updateSimpleEditorCollectionItem,removeSimpleEditorCollectionItem,moveSimpleEditorCollectionItem,validateSimpleEditorCollectionItems} from "./simple-editor-collections.js";
const configs=Object.freeze({tpl_biostudio_v1:{type:"products",noun:"product",price:"price",cta:"Ask on WhatsApp"},tpl_skillbridge_education_v1:{type:"services",noun:"course",price:"priceOrMeta",cta:"Course details"}});
export function flowCollection(doc,manifest){
 const c=Object.hasOwn(configs,manifest?.packageId)?configs[manifest.packageId]:null;
 if(!c||!Array.isArray(doc?.sections))return null;
 const matches=doc.sections.filter(s=>s.type===c.type);
 const section=matches.length===1?matches[0]:null;
 const definition=manifest.sections?.find(s=>s.type===c.type)?.editor?.find(f=>f.path==="props.items"&&f.control==="collection")?.collection;
 if(!section||!definition)return null;
 const items=section.props?.items,error=validateSimpleEditorCollectionItems(items,definition);
 return {...c,section,definition,items,error};
}
export function searchFlowItems(items,query,priceKey){
 const q=String(query||"").trim().toLowerCase();
 return (Array.isArray(items)?items:[]).filter(item=>!q||[item.title,item.description,item.label,item[priceKey]].some(v=>typeof v==="string"&&v.toLowerCase().includes(q)));
}
export function changeFlowItem(doc,manifest,action){
 const c=flowCollection(doc,manifest);
 if(!c||c.error||!action)return doc;
 const {section,definition,items}=c;
 const idKey=definition.idKey||"id",id=action.id;
 let next=items;
 if(action.type==="add"){
  if(typeof id!=="string"||!id.trim()||id.length>40||items.length>=definition.maxItems||items.some(i=>i[idKey]===id)||typeof action.title!=="string"||!action.title.trim()||action.title.length>2000)return doc;
  next=addSimpleEditorCollectionItem(items,definition,()=>id);
  next=updateSimpleEditorCollectionItem(next,definition,id,"title",action.title.trim());
  // Keep optional descriptions empty for newly created items, not starter copy.
  next=updateSimpleEditorCollectionItem(next,definition,id,"description","");
  if(c.noun==="course")next=updateSimpleEditorCollectionItem(next,definition,id,"cta_href","#sec_enquiry");
 }else{
  if(!items.some(i=>i[idKey]===id))return doc;
  if(action.type==="edit"){
   const field=definition.itemFields.find(f=>f.id===action.field);
   if(!field||typeof action.value!=="string"||action.value.length>(field.maxLength||2000))return doc;
   next=updateSimpleEditorCollectionItem(items,definition,id,action.field,action.value);
  }else if(action.type==="remove"){
   if(items.length<=(definition.minItems??0))return doc;
   next=removeSimpleEditorCollectionItem(items,definition,id);
  }else if(action.type==="move"&&(action.direction===-1||action.direction===1))next=moveSimpleEditorCollectionItem(items,definition,id,action.direction);
 }
 if(next===items)return doc;
 return {...doc,sections:doc.sections.map(s=>s===section?{...s,props:{...s.props,items:next}}:s)};
}
