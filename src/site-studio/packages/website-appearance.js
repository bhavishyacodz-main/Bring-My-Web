export const APPEARANCE_STATUS_TOKENS=Object.freeze({success:"#15803d",warning:"#a16207",error:"#b91c1c"});
export function colorLuminance(value){const parts=String(value||"").match(/[0-9a-f]{2}/gi);if(!/^#[0-9a-f]{6}$/i.test(value||"")||!parts)return 0;const [r,g,b]=parts.map(part=>{const channel=parseInt(part,16)/255;return channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;}
export function contrastRatio(first,second){const values=[colorLuminance(first),colorLuminance(second)].sort((a,b)=>b-a);return (values[0]+.05)/(values[1]+.05);}
const readableAccentText=(accent,preferred)=>preferred&&contrastRatio(preferred,accent)>=4.5?preferred:(contrastRatio("#111111",accent)>=contrastRatio("#ffffff",accent)?"#111111":"#ffffff");
const mixColor=(color,target,amount)=>"#"+[1,3,5].map(index=>Math.round(parseInt(color.slice(index,index+2),16)*(1-amount)+parseInt(target.slice(index,index+2),16)*amount).toString(16).padStart(2,"0")).join("");
const HEX_COLOR=/^#[0-9a-f]{6}$/i;
export function validateWebsitePalette(palette){for(const token of ["background","surface","foreground","muted","accent","accentText","border","hover","focus"])if(!HEX_COLOR.test(palette?.[token]||""))throw new Error("Palette "+String(palette?.label||palette?.id||"unknown")+" has an invalid "+token+" colour token.");for(const token of ["success","warning","error"])if(!HEX_COLOR.test(palette?.status?.[token]||""))throw new Error("Palette "+String(palette?.label||palette?.id||"unknown")+" has an invalid "+token+" status token.");if(palette?.category!=="light"&&palette?.category!=="dark")throw new Error("Palette category must be light or dark.");return palette;}
export function normalizeWebsitePalette(id,label,values,recommended=false){
 const background=values.background||values.canvas||"#ffffff",foreground=values.foreground||values.ink||"#172033",surface=values.surface||"#ffffff",accent=values.accent||"#334155",muted=values.muted||"#526176",border=values.border||"#d5dce7",category=colorLuminance(background)>.42?"light":"dark";
 const accentText=readableAccentText(accent,values.accentText||values.onAccent),derivedHover=mixColor(accent,category==="dark"?"#ffffff":"#000000",.1);
 const hover=values.hover&&contrastRatio(accentText,values.hover)>=4.5?values.hover:derivedHover;
 return validateWebsitePalette({id,label,category,background,surface,foreground,muted,accent,accentText,border,hover,focus:values.focus||accent,status:APPEARANCE_STATUS_TOKENS,recommended});
}
