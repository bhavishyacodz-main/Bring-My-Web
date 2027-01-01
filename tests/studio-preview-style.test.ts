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

describe("mobile and theme boundaries",()=>{
 it("does not apply platform link, disclosure or selected-button styling inside a customer preview",()=>{
  const css=read("src/features/designs/library.css");
  for(const selector of [
   ".bm-library summary:not(.bm-window *)",
   ".bm-library textarea:not([rows], .bm-window *)",
   ".bm-library button:not(.bm-window *)",
   ".bm-library a:not(.bm-window *)",
   '.bm-library button[aria-pressed="true"]:not(.bm-window *)',
  ])expect(css).toContain(selector);
  for(const selector of [".bm-library summary {",".bm-library a {",'.bm-library button[aria-pressed="true"] {'])expect(css).not.toContain(selector);
 });
 it("provides a local theme control and labeled preview device buttons in the owner studio",()=>{
  expect(read("src/app/dashboard/owner/templates/page.tsx")).toContain("<ThemeControl />");
  expect(read("src/features/designs/library.tsx")).toContain('role="group" aria-label="Customer preview device"');
  expect(read("src/features/designs/library.css")).toContain(".bm-library .bm-preview-controls button[aria-pressed=true]");
 });
 it("keeps FAQ controls, native device modes and long link controls touch-friendly",()=>{
  const launch=read("src/app/templates/launch.css");
  expect(launch).toContain(".bm-detail-info summary { box-sizing:border-box; min-height:44px");
  expect(launch).toContain(".customer-template-detail-shell .customer-template-preview-toolbar button { min-height:44px");
  const global=read("src/app/globals.css");
  expect(global).toContain(".workspace-link-address input { flex-basis:100%; font-size:16px; }");
  expect(global).toContain(".workspace-site-public-link > details canvas { display:block; max-width:100%");
 });
});
