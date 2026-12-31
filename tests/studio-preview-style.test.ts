import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
const read=(file:string)=>readFileSync(file,"utf8");
describe("SDK preview style delivery",()=>{
 it("loads scoped form, menu and canvas CSS before dynamic gallery previews",()=>{
   const layout=read("src/app/layout.tsx");
   for(const stylesheet of ["@/features/templates/instant/instant.css","@/features/designs/modules.css","@/features/designs/custom.css"])expect(layout).toContain(stylesheet);
 });
 it("keeps platform heading colors from overriding the custom canvas",()=>{
   expect(read("src/app/globals.css")).toContain(":not(.customer-template-preview-document *, .cl-site *, .ix *, .bm-custom *, .bm-menu *, .bm-cv *)");
   expect(read("src/features/designs/custom.css")).toContain(".bm-custom :is(h1,h2,h3,h4) { color: inherit; }");
 });
});
