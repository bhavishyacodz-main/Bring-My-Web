export const BIO_PACKAGE = "tpl_biostudio_v1";
export function updateBioSection(document, type, update) {
  if (!["products","contact_info"].includes(type)) throw new Error("Unsupported BioStudio section.");
  const matches = document.sections.filter(s => s.type === type);
  if (matches.length !== 1) throw new Error("Open Easy Editing to restore this section first.");
  return {...document, sections:document.sections.map(s => s === matches[0] ? {...s,props:update(s.props)} : s)};
}
export function newBioProduct(id) {
  return {id,title:"New product",description:"",price:"",priceNote:"",assetId:"",altText:"",ctaLabel:"Ask on WhatsApp",ctaHref:"#sec_contact_info"};
}
export function changeBioProducts(document, update) {
  return updateBioSection(document,"products",props => {
    const items = update(props.items);
    if (!Array.isArray(items) || items.length > 30 || new Set(items.map(i=>i.id)).size !== items.length) throw new Error("Use up to 30 unique products.");
    return {...props,items};
  });
}
