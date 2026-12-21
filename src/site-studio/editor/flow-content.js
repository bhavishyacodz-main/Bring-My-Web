// Explicit, session-scoped brand synchronization. No new stored metadata,
// global preferences, or renderer overrides. Independent fields remain independent.
const supported = new Set(["tpl_biostudio_v1","tpl_skillbridge_education_v1"]);
const unique = (doc,type) => {const rows=Array.isArray(doc?.sections)?doc.sections.filter(s=>s?.type===type):[];return rows.length===1?rows[0]:null;};
export function brandFooterMatch(packageId,doc) {
  if(!supported.has(packageId))return null;
  const header=unique(doc,"header"),footer=unique(doc,"footer");
  if(!header||!footer||footer.enabled===false||typeof header.props?.brandName!=="string"||typeof footer.props?.copyrightText!=="string")return null;
  const name=header.props.brandName,copy=footer.props.copyrightText;
  // Only exact name-only formats are eligible. Never infer a relationship from
  // an arbitrary substring, and never replace a custom legal notice.
  if(copy==="© "+name)return {prefix:"© ",suffix:""};
  const year=/^© (\d{4}) /.exec(copy);
  if(year&&copy===year[0]+name)return {prefix:year[0],suffix:""};
  if(packageId==="tpl_skillbridge_education_v1"&&copy==="© 2026 "+name+". Replace demo details before publishing.")return {prefix:"© 2026 ",suffix:". Replace demo details before publishing."};
  return null;
}
export function updateFlowBrand(packageId,doc,value,sync=false) {
  const header=unique(doc,"header");
  if(!supported.has(packageId)||!header||typeof value!=="string"||value.length>100||typeof header.props?.brandName!=="string")return doc;
  if(header.props.brandName===value)return doc;
  const match=sync?brandFooterMatch(packageId,doc):null;
  const footer=match?unique(doc,"footer"):null;
  const nextCopy=match?match.prefix+value+match.suffix:null;
  return {...doc,sections:doc.sections.map(s=>s===header?{...s,props:{...s.props,brandName:value}}:s===footer&&nextCopy.length<=180?{...s,props:{...s.props,copyrightText:nextCopy}}:s)};
}
export function contentShortcuts(packageId,doc,definitions){
  if(!supported.has(packageId)||!Array.isArray(definitions))return [];
  const bio=packageId==="tpl_biostudio_v1";
  const specs=[["header","props.brandName",bio?"Business name":"Academy name"],["hero","props.headline","Main headline"],["hero","props.subheadline","Introduction"],["contact_info",bio?"props.whatsapp":"props.phone",bio?"WhatsApp number":"Contact number"],["footer","props.copyrightText","Footer text"]];
  return specs.flatMap(([type,path,label])=>{const s=unique(doc,type),f=definitions.find(d=>d.type===type)?.editor?.find(f=>f.path===path);return s&&s.enabled!==false&&f?[{type,path,label,sectionId:s.id,fieldId:f.id}]:[]});
}
