export const listingDays=[3,7,15,30,90,180,365];
export type ListingPrices=Record<string,number>;
export function effectiveListingPlans<T extends {durationDays:number;priceInr:number}>(plans:T[],overrides:ListingPrices|undefined,custom=false):T[]{
 if(custom)return plans.length?listingDays.flatMap(durationDays=>{
   const priceInr=overrides?.[String(durationDays)];
   return priceInr?[{...(plans.find(p=>p.durationDays===durationDays)??plans[0]),durationDays,priceInr}]:[];
 }):[];
 return plans.map(plan=>({...plan,priceInr:overrides?.[String(plan.durationDays)]??plan.priceInr}));
}
export function plansForSite<T extends {templateId:string;siteId?:string}>(plans:T[],site?:{id:string;templateId:string}):T[]{
 if(!site)return [];
 const specific=plans.filter(plan=>plan.siteId===site.id);
 return specific.length?specific:plans.filter(plan=>!plan.siteId&&plan.templateId===site.templateId);
}
