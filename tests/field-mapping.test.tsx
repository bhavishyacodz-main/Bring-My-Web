import { studioMedia, withStudioPhoto } from "@/features/designs/media";
import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomPage } from "@/features/designs/custom";
import { inspectLayout, setFieldText, type Block } from "@/features/designs/layout";
import { configurePhoto, configureField, fieldManifest, personalize } from "@/features/designs/manifest";
import { peaceStory } from "@/features/designs/peace-story";
import { validatedStudioPackage } from "@/features/designs/validate-draft";
import { seed, snapshot, missingPackageField } from "@/features/designs/package";

const layout: Block = {tag:"section",children:[
  {tag:"span",bind:"recipient",text:"Meera"},
  {tag:"h1",fieldId:"recipient",label:"Recipient",required:true,maxLength:24,text:"Meera"},
  {tag:"p",text:"Meera"},
  {tag:"span",bind:"recipient",text:"Meera"},
]};
it("keeps explicit targets stable and independent, including references before definitions",()=>{
  const manifest = fieldManifest(layout);
  expect(manifest.fields).toHaveLength(2);
  expect(manifest.fields[0]).toMatchObject({id:"recipient",required:true,maxLength:24,targets:["root-1","root-0","root-3"]});
  const first=personalize(layout,{recipient:"मीरा ❤️"});
  const second=personalize(layout,{recipient:"Sana"});
  expect(first.children?.map(n=>n.text)).toEqual(["मीरा ❤️","मीरा ❤️","Meera","मीरा ❤️"]);
  expect(second.children?.[0].text).toBe("Sana");
  expect(fieldManifest(layout)).toEqual(manifest);
  expect(()=>personalize(layout,{recipient:"a".repeat(25)})).toThrow();
  expect(()=>personalize(layout,{missing:"x"})).toThrow();
});
it("rejects invalid bindings on receipt and after serialization",()=>{
  for(const bad of [{fieldId:"recipient"},{bind:"unknown"},{fieldId:"constructor"},{bind:"recipient",required:true},
    {bind:"recipient",text:"conflict"},{maxLength:0},{maxLength:null},{fieldId:"x",editable:false},{bind:"recipient",fieldId:"y"}]){
    expect(()=>inspectLayout({...layout,children:[...layout.children!,{tag:"p",text:"Meera",...bad} as Block]})).toThrow();
  }
});
it("round-trips independent customer snapshots and preserves publish review and tap indexes",()=>{
  const spec=validatedStudioPackage({...structuredClone(peaceStory),layout});
  const doc=seed(spec);
  const copy=snapshot(JSON.parse(JSON.stringify(doc)),spec.base)!;
  setFieldText(copy.layout!,0,"");
  expect(missingPackageField(copy)).toContain("Recipient");
  setFieldText(copy.layout!,0,"<b>नमस्ते</b>");
  const reopened=snapshot(JSON.parse(JSON.stringify(seed(copy))),spec.base)!;
  const html=renderToStaticMarkup(<CustomPage spec={reopened} form={null}/>);
  expect(html.match(/data-text-index="0"/g)).toHaveLength(3);
  expect(html.match(/&lt;b&gt;नमस्ते/g)).toHaveLength(3);
  expect(snapshot(doc,spec.base)?.layout?.children?.[0].text).toBe("Meera");
});
it("links and unlinks Peace Treaty fields through owner settings without altering the starter",()=>{
  const source=validatedStudioPackage(structuredClone(peaceStory)).layout!;
  const settings={source:"root-0-1",label:"Name",group:"Finale",required:true,maxLength:100};
  const linked=configureField(source,"root-5-1",{...settings,mode:"linked"});
  setFieldText(linked,1,"Anya");
  expect(linked.children?.[5].children?.[1].text).toBe("Anya");
  expect(inspectLayout(linked).fields).toHaveLength(26);
  expect(inspectLayout(source).fields).toHaveLength(27);
  const split=configureField(linked,"root-5-1",{...settings,mode:"editable"});
  setFieldText(split,1,"Kabir");
  expect(split.children?.[5].children?.[1].text).toBe("Anya");
  expect(()=>configureField(linked,"root-0-1",{...settings,mode:"locked"})).toThrow();
});

const gallery: Block = {tag:"section",children:[
  {tag:"h1",text:"Portfolio"},
  {tag:"photo",slot:"logo",label:"Logo",defaultImageUrl:"https://example.com/logo.jpg"},
  {tag:"photo",slot:"footer",label:"Footer"},
]};
it("round trips shared photos without sharing uploads across documents",()=>{
  const linked=configurePhoto(gallery,"root-2","logo",[]);
  expect(fieldManifest(linked).images[0].targets).toEqual(["root-1","root-2"]);
  const spec=validatedStudioPackage({...structuredClone(peaceStory),layout:linked});
  const original=seed(spec);
  const first=withStudioPhoto(original,"logo","customer-a");
  const second=withStudioPhoto(original,"logo","customer-b");
  function render(doc: typeof original){
    const restored=JSON.parse(JSON.stringify(doc));
    return renderToStaticMarkup(<CustomPage spec={snapshot(restored,spec.base)!} photos={studioMedia(restored)} form={null} live/>);
  }
  expect(render(first).match(/src="customer-a"/g)).toHaveLength(2);
  expect(render(second).match(/src="customer-b"/g)).toHaveLength(2);
  expect(render(first)).not.toContain("customer-b");
  expect(render(original).match(/logo.jpg/g)).toHaveLength(2);
  expect(render(withStudioPhoto(first,"logo",""))).toEqual(render(original));
  const separate=configurePhoto(linked,"root-2","",["photo-1"]);
  expect(separate.children?.[2]).toMatchObject({slot:"photo-2",defaultImageUrl:"https://example.com/logo.jpg"});
  expect(inspectLayout(gallery).photos).toHaveLength(2);
});
it("rejects orphaned, conflicting and misplaced photo copies",()=>{
  for(const copy of [{photoRef:"missing"},{photoRef:"logo",slot:"duplicate"},
    {photoRef:"logo",defaultImageUrl:"https://example.com/b.jpg"},{photoRef:"logo",tag:"div"}]){
    expect(()=>inspectLayout({...gallery,children:[...gallery.children!,{tag:"photo",...copy}]})).toThrow();
  }
});
