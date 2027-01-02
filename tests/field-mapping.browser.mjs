// Standalone browser contract. No network, credentials or hosted database required.
import { build } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { resolve } from "node:path";

const entry = resolve("tests/field-map-fixture.jsx");
const bundle = await build({
  configFile:false, logLevel:"error",
  resolve:{alias:{"@":resolve("src")}},
  define:{"process.env.NODE_ENV":'"production"'},
  plugins:[{name:"mapping-fixture",resolveId(id){if(id===entry)return id},load(id){
    if(id!==entry)return;
    return `
      import React,{useState} from 'react';
      import {createRoot} from 'react-dom/client';
      import {FieldMapper} from '@/features/designs/field-mapper';
      import {SectionEditor} from '@/features/designs/section-editor';
      import {fromHTML} from '@/features/designs/import-html';
      import {adaptHTML} from '@/features/designs/adapt-html';
      import {analyzeHTML} from '@/features/designs/analyze-html';
      import {previewDocument} from '@/features/designs/preview-document';
      import {inspectLayout,setFieldText} from '@/features/designs/layout';
      import {seed,snapshot} from '@/features/designs/package';
      import {fieldManifest} from '@/features/designs/manifest';
      const html='<section data-bmw-group="Cover"><h1 data-bmw-field="person" data-bmw-required data-bmw-maxlength="32">Meera</h1><p>Hello <span data-bmw-bind="person">Meera</span></p><p>Meera</p><img data-bmw-field="logo" alt="Long label for the company logo on the home page"><img data-bmw-field="footer" alt="Footer"></section>';
      window.mapping={fromHTML,adaptHTML,fieldManifest,analyzeHTML,previewDocument};
      function App(){
        const [spec,change]=useState(()=>fromHTML(html));
        const [selected,select]=useState(0);
        return <div className="bm-library"><FieldMapper spec={spec} page="home" change={change}/>
          <SectionEditor fields={inspectLayout(spec.layout).fields} selected={selected} select={select} preview={()=>{}} edit={(index,value)=>{
            const next=structuredClone(spec);setFieldText(next.layout,index,value);
            change(snapshot(JSON.parse(JSON.stringify(seed(next))),next.base));
          }}/>
          <output>{JSON.stringify(fieldManifest(spec.layout))}</output>
        </div>
      }
      createRoot(document.querySelector("main")).render(<App/>);
    `;
  }}],
  build:{write:false,lib:{entry,name:"Mapping",formats:["iife"]}},
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.setContent('<main></main>');
  for(const css of ["app/globals","features/designs/library","features/templates/instant/panel"])
    await page.addStyleTag({path:"src/"+css+".css"});
  await page.addScriptTag({content:bundle[0].output[0].code});
  await page.locator(".bm-mapping summary").click();
  await page.locator(".bm-mapping > label select").selectOption({index:3});
  await page.locator("[name=mode]").selectOption("linked");
  await page.locator("[name=source]").selectOption({index:1});
  await page.getByText("Apply mapping").click();
  const field=page.locator("textarea[data-field-index='0']");
  await field.fill("मीरा 🌿");
  const manifest=JSON.parse(await page.locator("output").innerText());
  assert.equal(manifest.fields[0].defaultValue,"मीरा 🌿");
  assert.equal(manifest.fields[0].targets.length,3);
  const footer=page.locator(".bm-mapping fieldset select").last();
  page.once("dialog",dialog=>dialog.accept());
  await footer.selectOption("logo");
  assert.equal(JSON.parse(await page.locator("output").innerText()).images[0].targets.length,2);
  await footer.selectOption("");
  assert.equal(JSON.parse(await page.locator("output").innerText()).images.length,2);
  for(const width of [320,360,375,390,414,768,1024,1440]){
    await page.setViewportSize({width,height:800});
    for(const mode of ["dark","light"]){
      assert(await page.evaluate(theme=>{
        document.documentElement.dataset.theme=theme;
        return document.documentElement.scrollWidth<=innerWidth+1;
      },mode),mode+" "+width);
    }
  }
  const designs=await page.evaluate(()=>{
    const {fromHTML,fieldManifest,analyzeHTML}=window.mapping;
    const examples=["Birthday","Wedding","Portfolio","Résumé","Registration","Restaurant","Business"];
    for(const name of examples){
      const doc=fromHTML('<section data-bmw-repeat="cards"><p data-bmw-bind="title"></p><h1 data-bmw-field="title">'+name+'</h1></section>');
      const [field]=fieldManifest(doc.layout).fields;
      if(field.defaultValue!==name||field.group!=="cards"||field.targets.length!==2)throw Error(name);
    }
    const scan=analyzeHTML('<a href="#absent">Go</a><img alt="Logo"><a href="tel:123">Call</a><script src="external.js"></script>');
    if(scan.issues.length!==2)throw Error("Missing diagnostics");
    return scan.detected.map(([key])=>key);
  });
  for(const key of ["Navigation","Image","Phone","Possible logo"])assert(designs.includes(key));
  await page.evaluate(()=>{
    const {analyzeHTML,fromHTML,adaptHTML,fieldManifest}=window.mapping;
    const raw='<h1>My studio</h1><img data-bmw-bind="logo" alt="Footer"><img data-bmw-field="logo" data-bmw-type="image" alt="Logo" src="https://example.com/logo.png">';
    for(const spec of [fromHTML(raw),adaptHTML(raw).spec]){
      const images=fieldManifest(spec.layout).images;
      if(images.length!==1 || images[0].targets.length!==2 || images[0].id!=="logo")throw Error("Image mapping");
    }
    if(analyzeHTML(raw).issues.length)throw Error("Unexpected mapping issue");
    for(const bad of [raw.replace("logo","absent"),raw.replace("https:","file:"),raw.replace("alt=",'src="https://example.com/other.png" alt='),raw+'<p data-bmw-field="logo">Test</p>']){
      if(!analyzeHTML(bad).issues.length)throw Error("Expected image warning");
      for(const convert of [fromHTML,adaptHTML]){
        let rejected=false;
        try{convert(bad)}catch{rejected=true}
        if(!rejected)throw Error("Invalid image accepted");
      }
    }
  });
  const report=await page.evaluate(()=>{
    const raw='<h1 data-bmw-field="who">Riya</h1><p data-bmw-bind="who">Riya</p><script>window.ran=true;addEventListener("bmw:fields-ready",()=>document.body.dataset.person=BMWFields.get("who"))</script>';
    const result=window.mapping.analyzeHTML(raw);
    const adapted=window.mapping.adaptHTML(raw);
    if(window.ran || JSON.stringify(adapted.spec).includes("window.ran"))throw Error("script escaped");
    const iframe=document.createElement("iframe");
    iframe.sandbox="allow-scripts"; iframe.srcdoc=window.mapping.previewDocument(raw);
    document.body.appendChild(iframe);
    return [result.fields.length,window.mapping.fieldManifest(adapted.spec.layout).fields[0].targets.length,adapted.notices.length];
  });
  assert.deepEqual(report.slice(0,2),[1,2]);
  assert(report[2]>0);
  await page.frameLocator("iframe").locator('body[data-person="Riya"]').waitFor();
  console.log("PASS mapping, snapshot reload, linked edits, 8 widths × 2 themes and sandbox read API");
}finally{await browser.close()}
