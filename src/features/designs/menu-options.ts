export type MenuOption={name:string;price:number};
export function menuUnitPrice(item:{price:number;variants?:MenuOption[];addOns?:MenuOption[]},variant=0,addOns:number[]=[]){
 return (item.variants?.[variant]?.price??item.price)+[...new Set(addOns)].reduce((sum,index)=>sum+(item.addOns?.[index]?.price??0),0);
}
export function menuSelectionName(item:{name:string;variants?:MenuOption[];addOns?:MenuOption[]},variant=0,addOns:number[]=[]){
 return [item.name,item.variants?.[variant]?.name,...addOns.map(index=>item.addOns?.[index]?.name)].filter(Boolean).join(" · ");
}
