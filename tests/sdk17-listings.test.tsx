import {it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {parsePackage} from "@/features/designs/package";
import {CustomPage} from "@/features/designs/custom";
import {plansForSite,effectiveListingPlans} from "@/features/designs/listing-prices";
import {menuSelectionName,menuUnitPrice} from "@/features/designs/menu-options";
import {sdkExample} from "@/features/designs/sdk-prompt";
import menu from "@/features/designs/menu.json";
it("isolates prices by site and preserves base durations",()=>{
 const base=[{templateId:"tpl",durationDays:3,priceInr:49},{templateId:"tpl",durationDays:7,priceInr:99}];
 const custom=effectiveListingPlans(base,{"3":29}).map(p=>({...p,siteId:"a"}));
 expect(plansForSite([...base,...custom],{id:"a",templateId:"tpl"}).map(p=>p.priceInr)).toEqual([29,99]);
 expect(plansForSite([...base,...custom],{id:"b",templateId:"tpl"}).map(p=>p.priceInr)).toEqual([49,99]);
});
it("validates variants and add-ons and calculates the exact chosen unit price",()=>{
 const item={...menu.menu.items[0],variants:[{name:"Small",price:100},{name:"Large",price:180}],addOns:[{name:"Extra cheese",price:20}]};
 const spec=parsePackage({...menu,menu:{...menu.menu,items:[item]}});
 expect(menuUnitPrice(spec.menu!.items[0],1,[0])).toBe(200);
 expect(menuSelectionName(item,1,[0])).toContain("Large · Extra cheese");
 expect(menuUnitPrice(item,1,[0,0])).toBe(200);
 expect(()=>parsePackage({...menu,menu:{...menu.menu,items:[{...item,variants:[{name:"Large",price:-5}]}]}})).toThrow();
});
it("renders accessible tabs, semantic tables, counter text and allowed icons",()=>{
 const spec=parsePackage({...sdkExample,layout:{tag:"div",children:[{tag:"h1",text:"Utility site"},{tag:"tabs",children:[{tag:"tab",label:"Details",children:[{tag:"p",text:"Details text"}]},{tag:"tab",label:"Pricing",children:[{tag:"table",children:[{tag:"tbody",children:[{tag:"tr",children:[{tag:"td",text:"₹99"}]}]}]}]}]},{tag:"counter",text:"42+"},{tag:"icon",icon:"check"},{tag:"registration"}]}});
 const html=renderToStaticMarkup(<CustomPage spec={spec} form={null}/>);
 expect(html).toContain('role="tablist"');expect(html).toContain("<tbody");expect(html).toContain("42+");expect(html).toContain("<svg");
 expect(()=>parsePackage({...sdkExample,layout:{tag:"div",children:[{tag:"p",text:"Text"},{tag:"tr",children:[{tag:"td",text:"Bad nesting"}]}]}})).toThrow();
});
