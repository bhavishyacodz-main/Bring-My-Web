// Mount the actual client components with two synthetic sessions. Bridge RPCs
// to isolated PostgreSQL connections, without hosted auth or network requests.
import { chromium } from "@playwright/test";
import {createRequire} from "node:module"
import assert from "node:assert/strict"
const {build}=createRequire(import.meta.url)("esbuild")

export async function verifyDesk({site,owner,renter}){
 const bundle=await build({
  stdin:{contents:`
    import {createRoot} from "react-dom/client"
    import Desk from "./src/features/rentals/rental-desk"
    import content from "./src/features/templates/packages/rent-anything-auto/v1/default-document.json"
    createRoot(document.querySelector("main")).render(<Desk site="${site}" content={content} version={1} owner={location.pathname==='/fleet'}/>)
  `,loader:"tsx",resolveDir:process.cwd()},
  plugins:[{name:"local",setup(b){
   b.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:"fixture",namespace:"fixture"}))
   b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:"export const createClient=()=>({auth:{getUser:async()=>({data:{user:{}}})},rpc:window.localRpc})"}))
  }}],
  define:{"process.env":"{}","process.env.NODE_ENV":'"production"'},jsx:"automatic",bundle:true,write:false,outdir:"memory"
 })
 const script=bundle.outputFiles.find(f=>f.path.endsWith(".js")).text
 const style=bundle.outputFiles.find(f=>f.path.endsWith(".css")).text
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||undefined})
 try{
 const errors=[]
 async function open(path,client,width){
  const p=await browser.newPage({viewport:{width,height:850}})
  p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
  p.setDefaultTimeout(6000)
  await p.exposeFunction("localRpc",async(name,params)=>{
   assert.equal(params.p_site,site)
   try{
    const result=name==="rental_catalogue"?await client.query("select public.rental_catalogue($1,$2) as value",[site,params.p_version]):
    await client.query("select public.rental_desk($1,$2,$3) as value",[site,params.p_action,params.p_data??{}])
    return {data:result.rows[0].value,error:null}
   }catch(e){errors.push(e.message);return {error:{code:e.code,message:e.message}}}
  })
  await p.route("**/*",route=>route.fulfill({contentType:"text/html",body:'<style>body{margin:0}'+style+'</style><main></main><script>'+script+'</script>'}))
  await p.goto("http://127.0.0.1/"+path)
  await p.waitForTimeout(350);console.log((await p.locator('body').innerText()).slice(0,230),errors);await p.getByText("Refresh",{exact:true}).waitFor()
  return p
 }
 const guest=await open('book',renter,360)
 const fleet=await open('fleet',owner,1280)
 const click=(p,name)=>p.getByRole("button",{name,exact:true}).click()
 const slot=h=>new Date(Date.now()+(h+5.5)*3600000).toISOString().slice(0,16)
 await guest.getByLabel("Pickup · IST").fill(slot(300))
 await guest.getByLabel("Return · IST").fill(slot(325))
 await guest.locator('[name=contact]').fill("Browser guest")
 await guest.getByLabel("Mobile number").fill("0000000000")
 await click(guest,'Request trip')
 await guest.getByText(/requested ·/i).waitFor()
 await guest.reload()
 await click(guest,"Trips")
 await guest.getByText(/requested ·/i).waitFor()
 await click(fleet,"Refresh")
 await fleet.getByText(/Browser guest/).waitFor()
 await click(fleet,'Reserve and offer for 30 minutes')
 await fleet.getByText(/offered ·/i).waitFor()
 await click(guest,"Refresh")
 await guest.getByText(/offered ·/i).waitFor()
 await guest.getByLabel(/I agree/).check()
 await click(guest,"Accept terms and quote")
 await guest.getByText(/accepted ·/i).waitFor()
 for(const page of [guest,fleet]) assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth))
 assert.deepEqual(errors,[])
 console.log("PASS mounted mobile request, reload, desktop offer, mobile acceptance and overflow")
 }finally{await browser.close()}
}
