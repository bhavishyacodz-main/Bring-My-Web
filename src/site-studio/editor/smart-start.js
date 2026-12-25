import bio from "../../features/templates/packages/bio-studio/v1/default-document.json" with {type:"json"};
import skill from "../../features/templates/packages/skillbridge-education/v1/default-document.json" with {type:"json"};
import rental from "../../features/templates/packages/rent-anything-auto/v1/default-document.json" with {type:"json"};
import gym from "../../features/templates/packages/gym-membership-manager/v1/default-document.json" with {type:"json"};
import {whatsappLink} from "@/lib/whatsapp-link.js";

// Read-only guidance derived from the real draft, never the sample projection.
// Completion is a suggestion, not a publishing or payment eligibility check.
const STARTERS = {"tpl_biostudio_v1":bio,"tpl_skillbridge_education_v1":skill,"tpl_rentanything_auto_v1":rental,"tpl_gym_membership_manager_v1":gym};
const clean = value => typeof value === "string" ? value.trim() : "";
const normalized = value => clean(value).replace(/\s+/g," ").toLowerCase();
const placeholder = new Set(["new product","new course","new service","untitled","untitled product","untitled course","untitled service","your business","your gym","your academy","business name","gym name","academy name"]);
function getSmartStartDraftSteps(packageId, document, definitions, { membershipPlans, assetUrls = {} } = {}) {
  if (!Object.hasOwn(STARTERS,packageId) || !Array.isArray(document?.sections) || !Array.isArray(definitions)) return [];
  const starter=STARTERS[packageId], isBio=packageId==="tpl_biostudio_v1", isGym=packageId==="tpl_gym_membership_manager_v1";
 if(packageId==="tpl_rentanything_auto_v1"){
  const get=(doc,type)=>doc.sections.find(section=>section?.type===type&&section.enabled!==false);
  const identity=get(document,"identity"),baseIdentity=get(starter,"identity");
  const fleet=get(document,"fleet"),baseFleet=get(starter,"fleet");
  const guide=get(document,"guide"),baseGuide=get(starter,"guide");
  const changed=(value,base)=>Boolean(clean(value)&&normalized(value)!==normalized(base));
  return [
   {id:"brand",target:"identity",label:"Rental business name",action:"Add your rental business name",detail:"Give your website a clear identity.",complete:changed(identity?.props?.businessName,baseIdentity?.props?.businessName)},
   {id:"city",target:"identity",label:"Operating city",action:"Set your operating city",detail:"Help customers understand where your service operates.",complete:changed(identity?.props?.city,baseIdentity?.props?.city)},
   {id:"pickup",target:"fleet",label:"Pickup location",action:"Set your vehicle pickup point",detail:"Tell customers where vehicle handover takes place.",complete:changed(fleet?.props?.pickupPoint,baseFleet?.props?.pickupPoint)},
   ...(guide? [{id:"policy",target:"guide",label:"Booking and pickup policy",action:"Review your booking and pickup policy",detail:"Explain deposit, cancellation, document and return expectations.",complete:changed(guide.props?.instructions,baseGuide?.props?.instructions)}] : [])
  ];
 }
  const find=type=>document.sections.find(s=>s?.type===type && s.enabled!==false);
  const editable=(type,path)=>definitions.some(d=>d.type===type && d.editor?.some(f=>f.path===path));
  const defaults=type=>starter.sections.find(s=>s.type===type)?.props||{};
  const steps=[];
  const header=find("header");
  if(header&&editable("header","props.brandName")){
    const name=normalized(header.props?.brandName);
    const starterName=normalized(defaults("header").brandName);
    const validName=name.length>=2&&name.length<=80&&!placeholder.has(name)&&name!==starterName;
    steps.push({id:"brand",target:"header",label:isBio?"Business name":isGym?"Gym name":"Academy name",action:isBio?"Add your business name":isGym?"Add your gym name":"Add your academy name",detail:"Use the real name customers know your business by.",complete:validName});
  }
  const introHero=find("hero"), starterHero=defaults("hero");
  if(introHero&&editable("hero","props.subheadline")){
    const current=clean(introHero.props?.subheadline),base=clean(starterHero.subheadline);
    steps.push({id:"story",target:"hero",label:isBio?"Business introduction":isGym?"Gym introduction":"Academy introduction",action:"Personalize your introduction",detail:"Replace the starter introduction with a clear explanation of what makes your business useful.",complete:Boolean(current&&normalized(current)!==normalized(base))});
  }
  const collectionTypes=isGym?["products","services"]:isBio?["products","services"]:["services"];
  // If the owner has chosen to hide a collection, never require restoring it.
  for(const type of collectionTypes){
    const section=find(type);
    if(!section||(!(isGym&&type==="products")&&!editable(type,"props.items")))continue;
    const word=isGym?(type==="products"?"membership plan":"service"):isBio?(type==="products"?"product":"service"):"course";
    const starterTitles=new Set((defaults(type).items||[]).map(item=>normalized(item.title)));
    const items=Array.isArray(section.props?.items)?section.props.items:[];
    const confirmedServiceIds=new Set(type==="services"&&isGym&&Array.isArray(document.metadata?.creativeStudioSetup?.confirmedServiceIds)?document.metadata.creativeStudioSetup.confirmedServiceIds:[]);
    const hasOwnItem=isGym&&type==="products"
      ? Array.isArray(membershipPlans)&&membershipPlans.some(plan=>plan.is_active!==false&&clean(plan?.name).length>=2&&Number.isFinite(Number(plan?.price_inr))&&Number(plan.price_inr)>0&&Number.isInteger(Number(plan?.duration_months))&&Number(plan.duration_months)>0)
      : items.some(item=>{
        const title=normalized(item?.title), description=normalized(item?.description);
        const starterItem=(defaults(type).items||[]).find(base=>base.id===item?.id);
        const customTitle=title.length>=2&&!placeholder.has(title)&&!starterTitles.has(title);
        const customDescription=description.length>=12&&description!==normalized(starterItem?.description);
        const explicitlyConfirmed=confirmedServiceIds.has(item?.id);
        return title.length>=2&&!placeholder.has(title)&&(customTitle||customDescription||explicitlyConfirmed);
      });
    steps.push({id:type,target:type,label:"Your first "+word,action:items.length?"Edit your "+word+" details":"Add "+(word==="course"?"a course":word==="service"?"a service":word==="membership plan"?"a membership plan":"a product"),detail:isGym?"Show members the plans and training you offer.":isBio?"Show customers what you offer.":"Show learners what you teach.",complete:hasOwnItem});
  }
  if(packageId==="tpl_skillbridge_education_v1"&&find("pricing")&&editable("pricing","props.items")){
    const pricing=find("pricing"),basePricing=defaults("pricing");
    const items=Array.isArray(pricing.props?.items)?pricing.props.items:[];
    const baseItems=Array.isArray(basePricing.items)?basePricing.items:[];
    const hasCustomPricing=items.some((item,index)=>{
      const base=baseItems[index]||{};
      return (clean(item?.title)&&normalized(item.title)!==normalized(base.title))||
        (clean(item?.price)&&normalized(item.price)!==normalized(base.price));
    });
    steps.push({id:"pricing",target:"pricing",label:"Course fees and options",action:"Review your course fees",detail:"Set accurate fees or make it clear that customers should enquire for current pricing.",complete:hasCustomPricing});
  }
  const hero=find("hero");
  if(header&&editable("header","props.logoAssetId")){
    const logoId=clean(header.props?.logoAssetId);
    steps.push({id:"logo",target:"header",label:"Business logo",action:"Add your business logo",detail:"Your logo is saved separately from the website hero photo.",complete:Boolean(/^ast_[A-Za-z0-9_-]{4,64}$/.test(logoId)&&clean(assetUrls[logoId]))});
  }
  const heroPhotoEditable=editable("hero","props.heroImageAssetId");
  if(hero&&heroPhotoEditable){
    const heroId=clean(hero.props?.heroImageAssetId);
    steps.push({id:"image",target:"hero",label:"Main website photo",action:"Add your main website photo",detail:"Choose the photo visitors will see on the first part of your website. The sample athlete image does not count as your own photo.",complete:Boolean(/^ast_[A-Za-z0-9_-]{4,64}$/.test(heroId)&&clean(assetUrls[heroId]))});
  } else if(isGym){
    steps.push({id:"image",target:"hero",label:"Main website photo",action:"Review your main website photo",detail:hero?"The photo control is not available here. Open Home page editing to review it; your current photo has not changed.":"The Home page is currently missing or hidden. Restore it before adding your main website photo.",complete:false,available:false});
  }
  const contact=find("contact_info");
  if(contact){
    const phone=clean(contact.props?.phone),phoneDigits=phone.replace(/[\\s()+.-]/g,"");
    const validPhone=/^[+\\d\\s().-]+$/.test(phone)&&/^[1-9]\\d{7,14}$/.test(phoneDigits);
    const email=clean(contact.props?.email);
    const validEmail=/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
    const whatsapp=clean(contact.props?.whatsapp);
    const validWhatsApp=Boolean(whatsappLink(whatsapp));
    const field=isBio?"whatsapp":"phone";
    const ordinary=clean(contact.props?.[field]),ordinaryDigits=ordinary.replace(/[\\s()+.-]/g,"");
    const validOrdinary=isBio?Boolean(whatsappLink(ordinary)):/^[+\\d\\s().-]+$/.test(ordinary)&&/^[1-9]\\d{7,14}$/.test(ordinaryDigits);
    const complete=isGym?(validPhone||validEmail||validWhatsApp):validOrdinary;
    if(isGym||editable("contact_info","props."+field)){
      steps.push({id:"contact",target:"contact_info",label:isGym?"Contact information":isBio?"WhatsApp number":"Contact number",action:isGym?"Add a phone number, email or WhatsApp number":isBio?"Add WhatsApp number":"Add contact number",detail:"Give customers and members a reliable way to reach you.",complete});
    }
  }
  return steps;
}


/**
 * Completion is evaluated twice: once against the live editor draft and once
 * against the exact document snapshot last acknowledged by the save service.
 * Asset references only count when their site-scoped URL has been resolved.
 */
export function getSmartStartSteps(packageId, document, definitions, options = {}) {
  const { savedDocument = document, assetUrls = {}, membershipPlans, saveFailed = false } = options;
  const draftSteps = getSmartStartDraftSteps(packageId, document, definitions, { membershipPlans, assetUrls });
  const savedSteps = getSmartStartDraftSteps(packageId, savedDocument, definitions, { membershipPlans, assetUrls });
  const savedById = new Map(savedSteps.map(step => [step.id, step]));
  const locations = {
    header: "At the top of your website",
    hero: "In the first part of your home page",
    about: "In the About area",
    services: "In the Training area",
    products: "In the Memberships area",
    testimonials: "In the Member reviews area",
    contact_info: "In the Contact area",
    footer: "At the bottom of your website",
    identity: "At the top of your website",
    fleet: "In your vehicle list",
    guide: "In your booking information",
    pricing: "In the course fees area"
  };
  return draftSteps.map(step => {
    const savedComplete = Boolean(savedById.get(step.id)?.complete);
    const draftComplete = Boolean(step.complete);
    const changed = savedComplete !== draftComplete;
    return {
      ...step,
      where: step.where || locations[step.target] || "On your website",
      complete: savedComplete,
      draftComplete,
      savedComplete,
      status: saveFailed && changed ? "error" : savedComplete && draftComplete ? "saved" : changed ? "unsaved" : "incomplete"
    };
  });
}
