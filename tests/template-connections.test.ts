import { expect, test } from "vitest";
import { sdkExample } from "../src/features/designs/sdk-prompt";
import { validatedStudioPackage } from "../src/features/designs/validate-draft";
import { inspectLayout } from "../src/features/designs/layout";
import { unreachablePages } from "../src/features/designs/page-check";
import { studioFormMessage } from "../src/features/designs/forms";
import { seed, snapshot } from "../src/features/designs/package";
import { studioMedia, withStudioPhoto } from "../src/features/designs/media";
import menu from "../src/features/designs/menu.json";

const heading = { tag: "h1", text: "Bakery" };
const page = (slug: string, target: string) => ({
  slug, title: slug,
  layout: { tag: "div", children: [heading, { tag: "a", page: target, text: "Next" }] },
});

test("check reachability through indirect and circular navigation", () => {
  const spec = validatedStudioPackage({
    ...sdkExample,
    layout: page("home","about").layout,
    pages: [page("about","contact"),page("contact","about"),page("hours","home")],
  });
  expect(unreachablePages(spec)).toEqual(["hours"]);
  expect(() => validatedStudioPackage({...spec, pages:[]})).toThrow();
});

test("cover and photo slots survive draft validation and replacement", () => {
  const url = "https://example.org/image.jpg";
  const spec = validatedStudioPackage({...sdkExample,layout:{tag:"div",children:[
    heading,{tag:"cover",defaultImageUrl:url},{tag:"photo",slot:"cake"}
  ]}});
  const doc = seed(spec);
  const changed = withStudioPhoto(doc,"cake","asset-1");
  expect(studioMedia(changed).cake).toBe("asset-1");
  expect(studioMedia(withStudioPhoto(changed,"cake","")).cake).toBeUndefined();
  expect(inspectLayout(snapshot(changed,spec.base)!.layout!).coverImage).toBe(url);
});

test("catalogue allows a menu and named enquiry together and validates answers", () => {
  const spec = validatedStudioPackage({...menu,version:2,layout:{tag:"div",children:[
    heading,{tag:"menu"},{tag:"registration",formId:"cake"}
  ]},forms:[{id:"cake",title:"Cake order",fields:[{id:"size",label:"Size",type:"text",required:true}]}]});
  const form = spec.forms![0];
  expect(studioFormMessage(form,{size:"Large"})).toContain("[Form: cake]");
  expect(()=>studioFormMessage(form,{size:""})).toThrow();
  expect(()=>validatedStudioPackage({...spec,forms:[{...form,id:"other"}]})).toThrow();
});

test("reject scripts, invalid motion and unsafe links before a draft is saved", () => {
  for (const invalid of [{tag:"script",text:"bad"},{tag:"a",href:"javascript:void(0)",text:"Go"},
    {...heading,animation:{duration:100,frames:[]}}]) {
    expect(()=>validatedStudioPackage({...sdkExample,layout:invalid})).toThrow();
  }
});
