import { buildSamplePreview, supportsSampleContent } from "../packages/sample-preview.js";
import SampleReviewNotice from "./SampleReviewNotice.jsx";
import EditorPreviewMode from "./EditorPreviewMode.jsx";
import {DIMW_PACKAGE,LEAD_PACKAGE} from "../packages/business-creative-presets.js";
import SkillStackTools from "../packages/skillbridge-education/SkillStackTools.jsx";
import {LayoutTemplate,Palette,ShoppingBag,Settings,ArrowLeft,Home,Check} from "lucide-react";
import BioStackTools from "../packages/bio-studio/BioStackTools.jsx";
import {bioStackDesigns,currentBioStackDesign,applyBioStackDesign,bioStackCoverDocument} from "../packages/bio-studio/stack-design-adapter.js";

import { placeSectionForm } from "./section-form-insertion.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { HERO_DESIGNS, applyHeroDesign } from "../parts-library/hero-designs.js";
import { ABOUT_DESIGNS, applyAboutDesign } from "../parts-library/about-designs.js";
import { SERVICES_DESIGNS, applyServicesDesign } from "../parts-library/services-designs.js";
import { applyCarouselDesignPreset } from "../parts-library/carousel-parts.js";

import { layoutBrowseOffset } from "./layout-rail.mjs";
import { layoutSelectionLabel } from "./editor-status.mjs";
import { layoutBrowseTarget } from "./creative-tool-presentation.mjs";



import {supportsFlowDesign,captureFlowLook,restoreFlowLook,flowLookEqual,commitFlowPreview} from "./flow-design.js";
import {flowSectionState,moveFlowSection,changeFlowSectionVisibility,removeFlowSection} from "./flow-sections.js";
import FlowItemManager from "./FlowItemManager.jsx";
import ActualLayoutCover from "./ActualLayoutCover.jsx";
import StackModeCarouselManager from "./StackModeCarouselManager.jsx";
import { createNativeSection, listAddableNativeSections } from "../parts-library/native-section-library.js";
import { UNIVERSAL_FORM_REGISTRY, listUniversalFormLibraryDefinitions, getUniversalFormLibraryDefinition } from "../forms/form-catalogue.js";
import { createUniversalFormLibrarySection } from "../forms/form-insertion.js";
import UniversalFormSection from "../forms/UniversalFormSection.jsx";
import UniversalFormAdvancedSettings from "../forms/UniversalFormAdvancedSettings.jsx";
import { evaluateUniversalFormCompatibility } from "../forms/form-compatibility.js";
import { getUniversalFormRuntimeCapabilities } from "../forms/form-template-capabilities.js";


// First launch: keep built-in enquiry forms; defer the optional form gallery to launch two.
const FORM_LIBRARY_ENABLED = false;
// Keep launch-two gallery detail styling out of the launch-one workspace.
if (FORM_LIBRARY_ENABLED) void import("../forms/universal-form-gallery-detail.css");

const GENERIC_DESIGNS = Object.freeze({
  header: [
    { id: "classic", name: "Classic navigation", description: "Brand and links in a balanced header.", category: "Classic" },
    { id: "centered", name: "Centered brand", description: "Place your business name at the centre.", category: "Focused" },
    { id: "compact", name: "Compact header", description: "A smaller, space-saving navigation.", category: "Compact" }
  ],
  footer: [
    { id: "classic", name: "Classic footer", description: "Brand, links and copyright in a simple layout.", category: "Classic" },
    { id: "centered", name: "Centered footer", description: "A centred closing section for your website.", category: "Focused" },
    { id: "columns", name: "Column footer", description: "Separate brand and social links into columns.", category: "Editorial" }
  ],
  products: [
    { id: "cards", name: "Product cards", description: "Balanced image and product details.", category: "Classic" },
    { id: "compact", name: "Compact grid", description: "Show more products in a tighter grid.", category: "Compact" },
    { id: "featured", name: "Featured products", description: "Give product cards more visual emphasis.", category: "Featured" },
    { id: "list", name: "Product list", description: "A clear, easy-to-scan list.", category: "Editorial" }
  ],
  pricing: [
    { id: "cards", name: "Pricing cards", description: "Compare plans in balanced cards.", category: "Classic" },
    { id: "featured", name: "Featured plan", description: "Emphasise the recommended plan.", category: "Featured" },
    { id: "compact", name: "Compact comparison", description: "A denser plan comparison.", category: "Compact" }
  ],
  gallery: [
    { id: "grid", name: "Gallery grid", description: "A balanced image grid.", category: "Classic" },
    { id: "masonry", name: "Masonry gallery", description: "An editorial staggered image layout.", category: "Editorial" },
    { id: "strip", name: "Wide image strip", description: "A horizontal gallery you can browse.", category: "Immersive" }
  ],
  portfolio: [
    { id: "cards", name: "Project cards", description: "Balanced cards for completed work.", category: "Classic" },
    { id: "featured", name: "Featured project", description: "Give the first project more space.", category: "Featured" },
    { id: "compact", name: "Compact projects", description: "Show more work at a glance.", category: "Compact" }
  ],
  testimonials: [
    { id: "cards", name: "Quote cards", description: "Individual cards for customer feedback.", category: "Classic" },
    { id: "minimal", name: "Minimal quotes", description: "A quieter, text-led presentation.", category: "Minimal" },
    { id: "featured", name: "Featured review", description: "Highlight the first customer quote.", category: "Featured" }
  ],
  faq: [
    { id: "accordion", name: "Simple accordion", description: "Expandable questions in a clean list.", category: "Classic" },
    { id: "cards", name: "Question cards", description: "Separate each answer into a card.", category: "Cards" },
    { id: "compact", name: "Compact FAQ", description: "A tighter, quick-scan layout.", category: "Compact" }
  ],
  contact_info: [
    { id: "split", name: "Split contact", description: "Business details beside your introduction.", category: "Classic" },
    { id: "centered", name: "Centered contact", description: "A centered contact card.", category: "Focused" },
    { id: "compact", name: "Compact details", description: "A concise contact information layout.", category: "Compact" }
  ],
  enquiry_form: [
    { id: "modern", name: "Modern form", description: "A balanced form with introduction.", category: "Classic" },
    { id: "minimal", name: "Minimal form", description: "A clean, compact enquiry form.", category: "Minimal" },
    { id: "wide", name: "Wide form", description: "A spacious form for longer enquiries.", category: "Spacious" }
  ]
});


const SECTION_DESIGNS = Object.freeze({
  hero: HERO_DESIGNS,
  about: ABOUT_DESIGNS,
  services: SERVICES_DESIGNS,
  carousel: [
    { id: "minimal", name: "Minimal", description: "Quiet spacing and restrained cards.", category: "Clean" },
    { id: "modern", name: "Modern", description: "Balanced cards with clear visual hierarchy.", category: "Modern" },
    { id: "elegant", name: "Elegant", description: "A refined, spacious presentation.", category: "Refined" },
    { id: "editorial", name: "Editorial", description: "A magazine-inspired content rhythm.", category: "Editorial" },
    { id: "creative", name: "Creative", description: "A more expressive card treatment.", category: "Expressive" },
    { id: "full-width", name: "Full width", description: "Give each item more room to stand out.", category: "Immersive" },
    { id: "compact-cards", name: "Compact cards", description: "Show more items in less space.", category: "Compact" }
  ],
  ...GENERIC_DESIGNS
});

function readUniversalFormConfig(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string") return null;
  try { return JSON.parse(value); } catch { return null; }
}
const humanizeLayout = (value) => String(value || "")
  .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
  .replace(/[_-]+/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

const designsForSection = (section, manifest) => {
  if (!section) return [];
  const definition = manifest?.sections?.find((item) => item.type === section.type);
  const variants = definition?.propsSchema?.properties?.layoutVariant?.enum;
  if (Array.isArray(variants) && variants.length) {
    return variants.map((id) => ({
      id,
      name: humanizeLayout(id),
      description: "Preview this section layout while keeping your existing content.",
      category: "Layout"
    }));
  }
  return SECTION_DESIGNS[section.type] || [];
};

const applyManifestDesign = (section, designId, manifest) => {
  const definition = manifest?.sections?.find((item) => item.type === section?.type);
  const variants = definition?.propsSchema?.properties?.layoutVariant?.enum;
  if (Array.isArray(variants) && variants.includes(designId)) {
    return { ...section, props: { ...(section.props || {}), layoutVariant: designId } };
  }
  return applyDesign(section, designId);
};

const applyDesign = (section, designId) => {
  if (section.type === "hero") return applyHeroDesign(section, designId);
  if (section.type === "about") return applyAboutDesign(section, designId);
  if (section.type === "services") return applyServicesDesign(section, designId);
  if (section.type === "carousel") return applyCarouselDesignPreset(section, designId);
  const registered = GENERIC_DESIGNS[section.type] || [];
  if (registered.some((design) => design.id === designId)) {
    return { ...section, props: { ...(section.props || {}), layoutVariant: designId } };
  }
  return section;
};

const labelFor = (section) => ({
  hero: "Hero",
  about: "About",
  services: "Services",
  carousel: "Carousel",
  header: "Header",
  footer: "Footer",
  products: "Products",
  gallery: "Gallery",
  testimonials: "Testimonials",
  contact: "Contact",
  pricing: "Pricing",
  portfolio: "Portfolio",
  faq: "FAQ",
  enquiry_form: "Enquiry form",
  universal_form: "Form"
}[section?.type] || String(section?.type || "Section").replace(/_/g, " "));

const canInsertUniversalForm = (manifest, form, layout) => {
  const result = evaluateUniversalFormCompatibility({
    form,
    layoutId: layout?.layoutId,
    layoutVersion: layout?.layoutVersion,
    manifest,
    runtime: getUniversalFormRuntimeCapabilities(manifest?.packageId)
  });
  return result.compatible;
};

// Purpose presets reuse the existing validated enquiry submission fields.
const enquiryPurposePresets = {
  academy: [
    ["Admission enquiry","Start your learning journey","Tell us which course interests you.","Course or learning goals","Course, class or learning goals","Send admission enquiry"],
    ["Demo class","Request a demo class","Tell us your preferred subject and availability.","Subject and preferred time","Subject, class and preferred date or time","Request demo class"],
    ["Course registration","Register your interest","Share your course choice so we can contact you.","Course and preferred batch","Course name and preferred batch","Request registration"],
    ["Counselling","Request academic counselling","Tell us what guidance you need.","Learning goals and questions","Your goals or questions","Request counselling"]
  ],
  agency: [
    ["Quick enquiry","Let's talk","Tell us how we can help your business.","Your enquiry","What do you need help with?","Send enquiry"],
    ["Quotation","Request a quotation","Share your requirements for a tailored estimate.","Scope and budget","Services, approximate budget and timeline","Request quote"],
    ["Consultation","Request a consultation","Tell us about your business and availability.","Goals and preferred time","Business goals and preferred date or time","Request consultation"],
    ["Project brief","Tell us about your project","Share your objectives and requirements.","Project requirements","Scope, objectives, budget and timeline","Send project brief"]
  ],
  business: [
    ["General enquiry","Send us an enquiry","Tell us how we can help.","Your enquiry","What would you like to know?","Send enquiry"],
    ["Appointment","Request an appointment","Tell us your preferred service and time.","Service and preferred time","Service, preferred date and time","Request appointment"],
    ["Service request","Request a service","Describe the service you need.","Service requirements","Service and relevant details","Request service"],
    ["Callback","Request a callback","Tell us why you would like us to call.","Reason and preferred time","Reason for callback and preferred time","Request callback"]
  ]
};
export default function StackModeDirectWorkspace({
  manifest,
  document,
  setDocument,
  assetUrls = {},
  Renderer,
  onUploadImage,
  onAssetUploaded,
  onClose,
  bioNav = null, bioTools = null, previewDevice = "auto", onPreviewDeviceChange, showSampleImages = false, onShowSampleImagesChange
}) {
  const [localSelectedId, setLocalSelectedId] = useState("");
  const isBio = Boolean(bioNav);
  const isAcademy=manifest?.packageId==="tpl_skillbridge_education_v1";
  const isDimw=manifest?.packageId===DIMW_PACKAGE,isLead=manifest?.packageId===LEAD_PACKAGE;
  const isSkill = isBio && (isAcademy||isDimw||isLead);
  const bioDesignMode=isBio&&!isSkill;
  const bioPanel = bioNav?.panel || "";
  const selectedId = isBio ? (bioPanel.startsWith("section:") ? bioPanel.slice(8) : "") : localSelectedId;
  const setSelectedId = id => {if(!isBio){setLocalSelectedId(id);return;}if(id){bioNav.navigate("section:"+id);}else if(selectedId){bioNav.back();}};
  const bioToolOpen = isBio && bioPanel !== "hub" && !bioPanel.startsWith("section:");
  const bioBusy = Boolean(bioTools?.busy);
  const flowDesignEnabled=isBio&&supportsFlowDesign(manifest?.packageId);
  const flowDesignOpen=flowDesignEnabled&&(bioPanel==="styles"||bioPanel==="colours");
  const [flowPreview,setFlowPreview]=useState(null);
  const [flowCompare,setFlowCompare]=useState(false);
  const activeFlowPreview=flowDesignOpen&&flowPreview?.base===document?flowPreview:null;
  const flowCandidate=activeFlowPreview?.candidate||document;
  const flowChanged=Boolean(activeFlowPreview&&!flowLookEqual(captureFlowLook(manifest.packageId,document),captureFlowLook(manifest.packageId,flowCandidate)));
  const cancelFlowDesign=()=>{setFlowPreview(null);setFlowCompare(false);};
  useEffect(()=>{let active=true;Promise.resolve().then(()=>{if(active&&(!flowDesignOpen||flowPreview?.base!==document)){setFlowPreview(null);setFlowCompare(false);}});return()=>{active=false;};},[flowDesignOpen,document,flowPreview?.base]);
  const stageFlowDesign=update=>{if(bioBusy||!flowDesignOpen)return;setFlowCompare(false);setFlowPreview(previous=>{const current=previous?.base===document?previous.candidate:document;const next=typeof update==="function"?update(current):update;return {base:document,candidate:restoreFlowLook(manifest.packageId,current,captureFlowLook(manifest.packageId,next))};});};
  const applyFlowDesign=()=>{if(bioBusy||!flowChanged)return;setDocument(current=>commitFlowPreview(current,activeFlowPreview));cancelFlowDesign();};
  const saveFlowLook=()=>{if(bioBusy||!flowDesignOpen)return;bioTools?.onSaveLook?.(captureFlowLook(manifest.packageId,flowCandidate));};
  const restoreSavedFlowLook=()=>{if(bioBusy||!bioTools?.savedLook)return;stageFlowDesign(current=>restoreFlowLook(manifest.packageId,current,bioTools.savedLook));};
  // committedDesign is the applied page choice; previewDesign is transient browsing state.
  const [committedDesign, setCommittedDesign] = useState(null);
  const [previewDesign, setPreviewDesign] = useState(null);
  const [carouselManagerOpen, setCarouselManagerOpen] = useState(false);
  const [addSectionOpen, setAddSectionOpen] = useState(false);
  const [formLibraryOpen, setFormLibraryOpen] = useState(false);
  const [formLibraryMode, setFormLibraryMode] = useState("add");
  const [formSearch, setFormSearch] = useState("");
  const [sectionTab, setSectionTab] = useState("layouts");
  const [selectedFormPreview, setSelectedFormPreview] = useState(null);
  const [formCustomizerOpen, setFormCustomizerOpen] = useState(false);
  const browseBackStateRef = useRef({});
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!formLibraryOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (selectedFormPreview) setSelectedFormPreview(null);
      else setFormLibraryOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formLibraryOpen, selectedFormPreview]);

  useEffect(() => {
    if (!formCustomizerOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setFormCustomizerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formCustomizerOpen]);

  const canvasRef = useRef(null);
  const railRef = useRef(null);
  const sections = Array.isArray(document?.sections) ? document.sections : [];
  const addableSections = useMemo(() => listAddableNativeSections(manifest, document), [manifest, document]);
  const universalForms = useMemo(() => listUniversalFormLibraryDefinitions(), []);
  const formInsertLock = useRef(false);
  const filteredForms = universalForms.filter(form => [form.title, form.category, form.description].join(" ").toLowerCase().includes(formSearch.trim().toLowerCase()));
  const selectedSection = sections.find((section) => section.id === selectedId) || null;
  const flowManage=flowDesignEnabled&&selectedSection?flowSectionState(document,manifest,selectedSection.id):null;
  const selectedUniversalForm = selectedSection?.type === "universal_form"
    ? (readUniversalFormConfig(selectedSection.props?.formConfig) || getUniversalFormLibraryDefinition(selectedSection.props?.formId, selectedSection.props?.formVersion) || UNIVERSAL_FORM_REGISTRY.get(selectedSection.props?.formId, selectedSection.props?.formVersion))
    : null;
  const designs = selectedSection ? (isSkill?(manifest.sections.find(d=>d.type===selectedSection.type)?.propsSchema?.properties?.layoutVariant?.enum?designsForSection(selectedSection,manifest):[]):isBio ? bioStackDesigns(selectedSection) : designsForSection(selectedSection, manifest)) : [];
  const currentDesignId = selectedSection
    ? (bioDesignMode ? currentBioStackDesign(document,selectedSection) : (selectedSection.props?.layoutVariant || selectedSection.props?.preset || designs[0]?.id || ""))
    : "";
  const committedDesignId = selectedSection && committedDesign?.sectionId === selectedSection.id
    ? committedDesign.designId
    : currentDesignId;
  const activeDesignId = selectedSection && previewDesign?.sectionId === selectedSection.id
    && designs.some((item) => item.id === previewDesign.designId)
    ? previewDesign.designId
    : committedDesignId;
  const previewDocument = useMemo(() => {
    if(flowDesignOpen)return flowCompare?document:flowCandidate;
    if (!selectedSection || !activeDesignId || activeDesignId === currentDesignId || previewDesign?.sectionId !== selectedSection.id) return document;
    if(bioDesignMode)return applyBioStackDesign(document,selectedSection.id,activeDesignId);
    return {
      ...document,
      sections: sections.map((section) =>
        section.id === selectedSection.id ? applyManifestDesign(section, activeDesignId, manifest) : section
      )
    };
  }, [document, sections, selectedSection, activeDesignId, currentDesignId, previewDesign, manifest, bioDesignMode,flowDesignOpen,flowCompare,flowCandidate]);

  const sampleDisplay = useMemo(() => buildSamplePreview(manifest?.packageId, previewDocument, assetUrls, showSampleImages), [manifest?.packageId, previewDocument, assetUrls, showSampleImages]);

  // Keep the committed baseline in sync with undo/redo or external draft updates.
  // An external applied-design change invalidates any transient preview for that section.
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active || !selectedSection) return;
      setCommittedDesign((current) =>
        current?.sectionId === selectedSection.id && current.designId === currentDesignId
          ? current
          : { sectionId: selectedSection.id, designId: currentDesignId }
      );
      setPreviewDesign(null);
    });
    return () => { active = false; };
  }, [selectedSection, currentDesignId]);

  useEffect(() => {
    if (selectedId || !canvasRef.current) return undefined;
    const nodes = Array.from(canvasRef.current.querySelectorAll("[data-section-id]"));
    const previous = nodes.map((node) => ({
      node,
      tabIndex: node.getAttribute("tabindex"),
      role: node.getAttribute("role"),
      label: node.getAttribute("aria-label"),
      draggable: node.getAttribute("draggable")
    }));
    nodes.forEach((node) => {
      node.setAttribute("tabindex", "0");
      node.setAttribute("role", "group");
      node.setAttribute("aria-label", "Select " + (node.getAttribute("data-section-type") || "website section") + " section to choose its design");
      const type = node.getAttribute("data-section-type");
      if (type !== "header" && type !== "footer") node.setAttribute("draggable", "true");
    });
    return () => previous.forEach(({ node, tabIndex, role, label, draggable }) => {
      if (!node.isConnected) return;
      if (tabIndex === null) node.removeAttribute("tabindex"); else node.setAttribute("tabindex", tabIndex);
      if (role === null) node.removeAttribute("role"); else node.setAttribute("role", role);
      if (label === null) node.removeAttribute("aria-label"); else node.setAttribute("aria-label", label);
      if (draggable === null) node.removeAttribute("draggable"); else node.setAttribute("draggable", draggable);
    });
  }, [selectedId, document]);

  const chooseSection = (sectionId) => {
    const section = sections.find((item) => item.id === sectionId);
    if (!section || section.enabled === false || bioBusy) return;
    const options = isSkill?(manifest.sections.find(d=>d.type===section.type)?.propsSchema?.properties?.layoutVariant?.enum?designsForSection(section,manifest):[]):isBio ? bioStackDesigns(section) : designsForSection(section, manifest);
    setSectionTab("layouts");
    setCarouselManagerOpen(false);
    const appliedDesignId = bioDesignMode ? currentBioStackDesign(document,section) : section.props?.layoutVariant || section.props?.preset || options[0]?.id || "";
    setSelectedId(section.id);
    setCommittedDesign({ sectionId: section.id, designId: appliedDesignId });
    setPreviewDesign(null);
  };

  useEffect(()=>{if(!isBio||!activeDesignId||!selectedId||sectionTab!=="layouts")return;const rail=railRef.current,card=Array.from(rail?.querySelectorAll("[data-design-id]")||[]).find(n=>n.dataset.designId===activeDesignId);if(!rail||!card)return;const delta=card.getBoundingClientRect().left-rail.getBoundingClientRect().left+(card.offsetWidth-rail.clientWidth)/2;rail.scrollTo({left:rail.scrollLeft+delta,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});},[isBio,activeDesignId,selectedId,sectionTab]);
  const previewDesignOption = (designId) => {
    if (bioBusy || !selectedSection || !designs.some((item) => item.id === designId)) return;
    setPreviewDesign((current) => current?.sectionId === selectedSection.id && current.designId === designId
      ? current
      : { sectionId: selectedSection.id, designId });
  };

  const browseLayout = (direction, fromId = activeDesignId) => {
    if (bioBusy || !direction) return;
    const targetId = layoutBrowseTarget(designs, fromId, direction);
    if (!targetId) return;
    previewDesignOption(targetId);
    const card = Array.from(railRef.current?.querySelectorAll("[data-design-id]") || []).find(node => node.dataset.designId === targetId);
    card?.focus({ preventScroll: true });
    if(!isBio)card?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };

  const handleSectionDragStart = (event) => {
    if(bioBusy||flowDesignOpen||flowDesignEnabled){event.preventDefault();return;}
    const node = event.target.closest?.("[data-section-id]");
    const section = sections.find((item) => item.id === node?.getAttribute("data-section-id"));
    if (!section || ["header", "footer"].includes(section.type) || !event.dataTransfer) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", section.id);
    node.classList.add("ss-direct-dragging");
  };

  const handleSectionDragOver = (event) => {
    const node = event.target.closest?.("[data-section-id]");
    if (!node || !event.dataTransfer) return;
    const target = sections.find((item) => item.id === node.getAttribute("data-section-id"));
    if (!target || ["header", "footer"].includes(target.type)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    node.classList.add("ss-direct-drop-target");
  };

  const handleSectionDrop = (event) => {
    if(bioBusy||flowDesignOpen||flowDesignEnabled){event.preventDefault();return;}
    const node = event.target.closest?.("[data-section-id]");
    const targetId = node?.getAttribute("data-section-id");
    const sourceId = event.dataTransfer?.getData("text/plain");
    if (!sourceId || !targetId || sourceId === targetId) return;
    const source = sections.find((item) => item.id === sourceId);
    const target = sections.find((item) => item.id === targetId);
    if (!source || !target || ["header", "footer"].includes(source.type) || ["header", "footer"].includes(target.type)) return;
    event.preventDefault();
    setDocument((current) => {
      const next = [...current.sections];
      const movable = next.filter((item) => !["header", "footer"].includes(item.type));
      const from = movable.findIndex((item) => item.id === sourceId);
      const to = movable.findIndex((item) => item.id === targetId);
      if (from < 0 || to < 0) return current;
      const [moved] = movable.splice(from, 1);
      movable.splice(to, 0, moved);
      let cursor = 0;
      return { ...current, sections: next.map((item) => ["header", "footer"].includes(item.type) ? item : movable[cursor++]) };
    });
    returnToPage();
  };

  const handleSectionDragEnd = () => {
    canvasRef.current?.querySelectorAll(".ss-direct-dragging,.ss-direct-drop-target").forEach((node) => node.classList.remove("ss-direct-dragging", "ss-direct-drop-target"));
  };

  const handleCanvasClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if(flowDesignOpen)return;
    const sectionNode = event.target.closest?.("[data-section-id]");
    if (sectionNode) chooseSection(sectionNode.getAttribute("data-section-id"));
  };

  const handleCanvasKeyDown = (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const sectionNode = event.target.closest?.("[data-section-id]");
    if (!sectionNode) return;
    event.preventDefault();
    event.stopPropagation();
    if(flowDesignOpen)return;
    chooseSection(sectionNode.getAttribute("data-section-id"));
  };

  const applySelectedDesign = (fallbackDesignId) => {
    if (bioBusy || !selectedSection) return;
    // Commit the transient preview, not the last persisted choice or an unrelated rail item.
    const designId = previewDesign?.sectionId === selectedSection.id
      && (!fallbackDesignId || previewDesign.designId === fallbackDesignId)
      ? previewDesign.designId
      : fallbackDesignId || activeDesignId;
    if (!designs.some((item) => item.id === designId)) return;
    if (designId === currentDesignId) { setPreviewDesign(null); return; }
    setDocument((current) => bioDesignMode ? applyBioStackDesign(current,selectedSection.id,designId) : ({
      ...current,
      sections: current.sections.map((section) =>
        section.id === selectedSection.id ? applyManifestDesign(section, designId, manifest) : section
      )
    }));
    setCommittedDesign({ sectionId: selectedSection.id, designId });
    setPreviewDesign(null);
  };

  const selectUniversalForm = (form) => {
    if (!FORM_LIBRARY_ENABLED) return;
    if (formLibraryMode === "replace" && (!selectedSection || !["enquiry_form", "universal_form"].includes(selectedSection.type))) return;
    const compatibility = evaluateUniversalFormCompatibility({
      form,
      manifest,
      runtime: getUniversalFormRuntimeCapabilities(manifest?.packageId)
    });
    if (!compatibility.compatible) return;
    if (formInsertLock.current) return;
    const replacement = createUniversalFormLibrarySection({ manifest, form });
    if (formLibraryMode === "replace" && !window.confirm("Replace this form and its settings? Existing submitted enquiries are not changed.")) return;
    formInsertLock.current = true;
    setDocument((current) => placeSectionForm(current, replacement, { mode: formLibraryMode, anchorId: selectedId }));
    setFormLibraryOpen(false);
    setSelectedFormPreview(null);
    setFormCustomizerOpen(false);
    setAddSectionOpen(false);
    setSelectedId(formLibraryMode === "replace" ? selectedSection.id : replacement.id);
    setSectionTab("layouts");
    setCommittedDesign(null);
    setPreviewDesign(null);
  };

  const openFormLibrary = (mode = "add") => {
    if (!FORM_LIBRARY_ENABLED) return;
    formInsertLock.current = false;
    setFormLibraryMode(mode);
    setFormSearch("");
    setSelectedFormPreview(null);
    setFormLibraryOpen(true);
  };

  const addNativeSection = (type) => {
    const definition = manifest?.sections?.find((item) => item.type === type);
    if (!definition) return;
    const section = createNativeSection(definition);
    setDocument((current) => {
      if (current.sections.some((item) => item.type === type)) return current;
      const next = [...current.sections];
      const footerIndex = next.findIndex((item) => item.type === "footer");
      next.splice(footerIndex < 0 ? next.length : footerIndex, 0, section);
      return { ...current, sections: next };
    });
    setAddSectionOpen(false);
    const initialDesignId = section.props?.layoutVariant || designsForSection(section, manifest)[0]?.id || "";
    setSelectedId(section.id);
    setCommittedDesign({ sectionId: section.id, designId: initialDesignId });
    setPreviewDesign(null);
  };

  const moveSelectedSection = (direction) => {
    if (bioBusy || !selectedSection || ["header", "footer"].includes(selectedSection.type)) return;
    if(flowDesignEnabled){setDocument(current=>moveFlowSection(current,manifest,selectedSection.id,direction<0?"up":"down"));setPreviewDesign(null);return;}
    setDocument((current) => {
      const next = [...current.sections];
      const indices = next.map((item, index) => ({ item, index })).filter(({ item }) => !["header", "footer"].includes(item.type)).map(({ index }) => index);
      const position = indices.findIndex((index) => next[index].id === selectedSection.id);
      const target = position + direction;
      if (position < 0 || target < 0 || target >= indices.length) return current;
      [next[indices[position]], next[indices[target]]] = [next[indices[target]], next[indices[position]]];
      return { ...current, sections: next };
    });
    // Keep the current section ID and Manage tab open for repeated moves.
    setPreviewDesign(null);
  };

  const returnToPage = () => {
    if(isBio){bioNav.home();}else setSelectedId("");
    setCommittedDesign(null);
    setPreviewDesign(null);
    setFormCustomizerOpen(false);
  };

  // Keep Android/browser Back inside Stack Mode; close nested UI before leaving the editor.
  useEffect(() => {
    browseBackStateRef.current = { selectedFormPreview, formLibraryOpen, formCustomizerOpen, carouselManagerOpen, addSectionOpen, selectedId };
  }, [selectedFormPreview, formLibraryOpen, formCustomizerOpen, carouselManagerOpen, addSectionOpen, selectedId]);
  useEffect(() => {
    if(isBio)return undefined;
    window.history.pushState({ ...(window.history.state || {}), __dimwStackMode: true }, "", window.location.href);
    const handlePopState = () => {
      const current = browseBackStateRef.current;
      if (current.selectedFormPreview) setSelectedFormPreview(null);
      else if (current.formLibraryOpen) setFormLibraryOpen(false);
      else if (current.formCustomizerOpen) setFormCustomizerOpen(false);
      else if (current.carouselManagerOpen) setCarouselManagerOpen(false);
      else if (current.addSectionOpen) setAddSectionOpen(false);
      else if (current.selectedId) {
        setSelectedId("");
        setCommittedDesign(null);
        setPreviewDesign(null);
      } else {
        onCloseRef.current?.();
        return;
      }
      window.history.pushState({ ...(window.history.state || {}), __dimwStackMode: true }, "", window.location.href);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isBio, setSelectedId]);
  useEffect(()=>{if(!isBio||!selectedId)return;const canvas=canvasRef.current;const node=Array.from(canvas?.querySelectorAll("[data-section-id]")||[]).find(n=>n.dataset.sectionId===selectedId);if(node)canvas.scrollTop=Math.max(0,node.getBoundingClientRect().top-canvas.getBoundingClientRect().top+canvas.scrollTop);},[isBio,selectedId]);
  const openBioTool=panel=>{if(bioBusy)return;setPreviewDesign(null);if(panel!=="styles"&&panel!=="colours")cancelFlowDesign();bioNav.navigate(panel);};
  useEffect(()=>{if(!isBio||!bioToolOpen)return;const type=bioPanel==="products"||bioPanel.startsWith("product:")?(isSkill?"services":"products"):bioPanel==="settings"?"contact_info":bioPanel==="styles"?"header":"";if(!type)return;const canvas=canvasRef.current,section=canvas?.querySelector("[data-section-type=\""+type+"\"]");if(!canvas||!section)return;const item=bioPanel.startsWith("product:")?Array.from(section.querySelectorAll("[data-bio-item-id]")).find(n=>n.dataset.bioItemId===bioPanel.slice(8)):null;const node=item||section;if(item)item.setAttribute("data-bio-editing","true");const frame=requestAnimationFrame(()=>{canvas.scrollTop=Math.max(0,node.getBoundingClientRect().top-canvas.getBoundingClientRect().top+canvas.scrollTop-8);});return()=>{cancelAnimationFrame(frame);item?.removeAttribute("data-bio-editing");};},[isBio,isSkill,bioPanel,bioToolOpen]);

  return <main className={"ss-direct-workspace"+(isBio?" bio-ps5":"")+(isSkill?" skillbridge-ps5":"") + (sections.some((item) => item.enabled === false) ? " ss-direct-workspace--has-hidden-sections" : "")} data-creative-device={isBio?previewDevice:undefined} data-editing-section={selectedSection?.type || "none"} aria-label="Change website layout">
    <header className="ss-direct-topbar">
      <span className="ss-direct-brand">{isDimw?"DIMW · CREATIVE STUDIO":isLead?"LEADFLOW · CREATIVE STUDIO":isSkill?"SKILLBRIDGE · CREATIVE STUDIO":isBio?"BIOSTUDIO · CREATIVE STUDIO":"CHANGE LAYOUT"}</span>
      <span className="ss-direct-step">{selectedSection ? "CUSTOMIZE " + labelFor(selectedSection).toUpperCase() : "TAP A SECTION TO CHANGE ITS LOOK"}</span>
      <div className="ss-direct-top-actions">
        {isBio&&onPreviewDeviceChange&&<button type="button" className="bio-ps5-back bio-ps5-back-secondary" aria-label="Switch preview device" onClick={()=>onPreviewDeviceChange(previewDevice==="desktop"?"mobile":"desktop")}>{previewDevice==="desktop"?"Mobile":"Desktop"}</button>}
        {!isBio&&!selectedSection ? <button type="button" className="ss-direct-add-section" onClick={() => setAddSectionOpen((open) => !open)}>{addSectionOpen ? "Close section library" : "＋ Add section"}</button> : null}
        {isBio&&<>{bioPanel!=="hub"&&<><button type="button" className="bio-ps5-back bio-ps5-back-secondary" disabled={bioBusy} onClick={()=>{setPreviewDesign(null);bioNav.back();}}><ArrowLeft size={15}/> Back</button><button type="button" className="bio-ps5-back bio-ps5-home" aria-label="Main screen" title="Return to customization home" disabled={bioBusy} onClick={()=>{setPreviewDesign(null);setCommittedDesign(null);setSectionTab("layouts");bioNav.home();}}><Home size={15}/> Main</button></>}<button type="button" className="bio-ps5-back bio-ps5-done" title="Return to Easy Editing; save your draft separately" disabled={bioBusy} onClick={()=>{setPreviewDesign(null);bioNav.exit();}}><Check size={15}/> Done</button></>}{!isBio&&<button type="button" className="ss-direct-exit" onClick={onClose}>Done</button>}
      </div>
    </header>
    {supportsSampleContent(manifest?.packageId)&&onShowSampleImagesChange&&<div className="ss-editor-preview-tools"><EditorPreviewMode sample={showSampleImages} onChange={onShowSampleImagesChange} disabled={bioBusy}/><SampleReviewNotice packageId={manifest?.packageId} document={document} displayDocument={sampleDisplay.document} canvasClass="ss-direct-canvas" disabled={bioBusy} onEditSection={bioTools?.onEditContent}/></div>}
    <section className="ss-direct-page" aria-label="Live website canvas">
      {FORM_LIBRARY_ENABLED && formLibraryOpen ? <div className="ss-form-library-backdrop" role="presentation">
        <section className={"ss-form-library-modal" + (selectedFormPreview ? " ss-form-library-modal--detail" : "")} role="dialog" aria-modal="true" aria-labelledby="ss-form-library-title">
          {selectedFormPreview ? <div className="ss-form-library-detail">
            <header className="ss-form-library-detail__header">
              <button type="button" className="ss-form-library-back" onClick={() => setSelectedFormPreview(null)}>← Back</button>
              <span className="ss-form-library-eyebrow">FORM PREVIEW</span>
              <button type="button" className="ss-form-library-close" onClick={() => setSelectedFormPreview(null)} aria-label="Back to choose form">×</button>
            </header>
            <div className="ss-form-library-detail__content">
              <div className="ss-form-library-detail__copy">
                <span>{selectedFormPreview.category.replace(/[-_]/g, " ")}</span>
                <h2 id="ss-form-library-title">{selectedFormPreview.title}</h2>
                <p>{selectedFormPreview.description}</p>
                <small>VERSION {selectedFormPreview.formVersion} · {selectedFormPreview.fields.length} FIELDS</small>
              </div>
              <div className="ss-form-library-live-preview">
                <UniversalFormSection section={{
                  id: "form-library-live-preview",
                  type: "universal_form",
                  enabled: true,
                  props: {
                    formId: selectedFormPreview.formId,
                    formVersion: 1,
                    formConfig: JSON.stringify(selectedFormPreview)
                  }
                }} preview />
              </div>
            </div>
            <footer className="ss-form-library-detail__footer">
              <span>{formLibraryMode === "replace" ? "Preview only · replacement requires confirmation." : "Preview only · adds a new form without changing existing sections."}</span>
              <button type="button" className="ss-form-library-select" disabled={!canInsertUniversalForm(manifest, selectedFormPreview, null)} onClick={() => selectUniversalForm(selectedFormPreview)}>{formLibraryMode === "replace" ? "Replace form" : "Add this form"}</button>
            </footer>
          </div> : <>
            <header className="ss-form-library-modal__header">
              <div><span className="ss-form-library-eyebrow">FORM LIBRARY</span><h2 id="ss-form-library-title">Choose a form</h2><p>Tap a design to see its full preview.</p></div>
              <button type="button" className="ss-form-library-close" autoFocus onClick={() => setFormLibraryOpen(false)} aria-label="Close form library">×</button>
            </header>
            <div className="ss-form-library-toolbar"><label htmlFor="ss-form-search">Find a form</label><input id="ss-form-search" type="search" value={formSearch} onChange={event => setFormSearch(event.target.value)} placeholder="Search by purpose or name"/><small>{formLibraryMode === "replace" ? "Replace selected form" : "Add a separate form"}</small></div>
            <div className="ss-form-library-grid">{filteredForms.length === 0 && <p role="status">No matching forms. Try another search.</p>}{filteredForms.map((form) => {
              const compatible = canInsertUniversalForm(manifest, form, null);
              return <button type="button" className="ss-form-library-card" key={form.formId + "@" + form.formVersion} disabled={!compatible} onClick={() => setSelectedFormPreview(form)}>
                <span className={"ss-form-library-preview ss-form-library-preview--" + form.formId} aria-hidden="true">
                  {form.formId === "customer-feedback" ? <span className="ss-form-library-preview__stars">★★★★★</span> : null}
                  {form.fields.slice().sort((a,b) => a.display.order - b.display.order).map(field => <i key={field.fieldId} className={"ss-form-library-preview__field ss-form-library-preview__field--" + field.type + " ss-form-library-preview__field--" + field.display.width} />)}
                  <b className="ss-form-library-preview__submit"/>
                </span>
                <span className="ss-form-library-card__body">
                  <span className="ss-form-library-card__meta"><span>{form.category.replace(/[-_]/g, " ")}</span><strong>{form.fields.length} FIELDS</strong></span>
                  <strong className="ss-form-library-card__title">{form.title}</strong>
                  <span className="ss-form-library-card__description">{form.description}</span>
                  <span className="ss-form-library-card__hint">{compatible ? "Tap to preview →" : "Unavailable in this template"}</span>
                </span>
              </button>;
            })}</div>
          </>}
        </section>
      </div> : null}
      {addSectionOpen ? <section className="ss-direct-add-library" aria-label="Add a website section"><div><strong>Ready-made sections</strong><span>Choose a part to add to your page.</span></div>{FORM_LIBRARY_ENABLED && <button type="button" onClick={() => openFormLibrary("add")} disabled={!universalForms.some(form => canInsertUniversalForm(manifest, form, null))}>＋ Add a form</button>}{addableSections.length ? <div className="ss-direct-add-grid">{addableSections.map((item) => <button type="button" key={item.type} onClick={() => addNativeSection(item.type)}><strong>{item.name}</strong><small>{item.description}</small><span>Add section →</span></button>)}</div> : <p>All available sections are already on this page.</p>}</section> : null}
      {sections.some((item) => item.enabled === false) ? <section className="ss-direct-hidden-sections" aria-label="Hidden website sections"><strong>Hidden sections</strong>{sections.filter((item) => item.enabled === false).map((item) => <button type="button" key={item.id} onClick={() => setDocument((current) => ({ ...current, sections: current.sections.map((section) => section.id === item.id ? { ...section, enabled: true } : section) }))}>Show {labelFor(item)}</button>)}</section> : null}
      <div className="ss-direct-canvas" ref={canvasRef} onClickCapture={handleCanvasClick} onKeyDownCapture={handleCanvasKeyDown} onDragStartCapture={handleSectionDragStart} onDragOverCapture={handleSectionDragOver} onDropCapture={handleSectionDrop} onDragEndCapture={handleSectionDragEnd}>
        {Renderer ? (showSampleImages ? <Renderer document={sampleDisplay.document} preview assetUrls={sampleDisplay.assetUrls} /> : <Renderer document={previewDocument} preview assetUrls={assetUrls} />) : <p className="ss-direct-unavailable">The website preview is unavailable.</p>}
      </div>
    </section>
    {selectedSection ? <section className="ss-direct-context-menu" aria-label={labelFor(selectedSection) + " contextual options"}>
      <div className="ss-direct-context-head">
        <div className="ss-direct-context-title"><span className="ss-direct-context-kicker">NOW EDITING</span><strong>{labelFor(selectedSection)}</strong><small>{selectedSection.type === "enquiry_form" || selectedSection.type === "universal_form" ? "Choose a form style or open the shared form library." : "Choose a layout using the examples below. Your content stays the same."}</small></div>
        <button type="button" className="ss-direct-context-close" disabled={bioBusy} onClick={returnToPage} aria-label="Close section menu">×</button>
      </div>
      {isBio&&selectedSection.type===(isSkill?"services":"products")&&<button type="button" className="bio-section-action" disabled={bioBusy} onClick={()=>openBioTool("products")}>{isAcademy?"Manage courses":isSkill?"Manage services":"Manage products"}</button>}{isBio&&selectedSection.type==="contact_info"&&<button type="button" className="bio-section-action" disabled={bioBusy} onClick={()=>openBioTool("settings")}>Business details</button>}<div className="ss-direct-section-tabs" role="group" aria-label="Section editing tools"><button type="button" aria-pressed={sectionTab === "layouts"} onClick={() => setSectionTab("layouts")}>Layouts</button><button type="button" aria-pressed={sectionTab === "manage"} onClick={() => { setPreviewDesign(null); setSectionTab("manage"); }}>Manage section</button></div>
      {isAcademy&&selectedSection.type==="enquiry_form"&&sectionTab==="layouts"&&<button type="button" className="bio-section-action" disabled={bioBusy} onClick={()=>bioTools?.onEditContent?.("enquiry_form")}>Edit form fields and settings</button>}{isSkill&&selectedSection.type==="enquiry_form"&&sectionTab==="layouts"&&<div className="skill-form-style-picker"><span>FORM PURPOSE · REPLACES FORM COPY</span><div role="group" aria-label="Form purpose">{enquiryPurposePresets[isAcademy?"academy":isLead?"agency":"business"].map(([label,title,description,messageLabel,messagePlaceholder,submitButtonLabel])=><button key={label} type="button" disabled={bioBusy} aria-pressed={selectedSection.props.title===title&&selectedSection.props.submitButtonLabel===submitButtonLabel} onClick={()=>{if(isAcademy&&!window.confirm("Replace the current form title, description, message label, placeholder and submit button text with this purpose?"))return;setPreviewDesign(null);setDocument(current=>({...current,sections:current.sections.map(item=>item.id===selectedSection.id?{...item,props:{...item.props,title,description,messageLabel,messagePlaceholder,submitButtonLabel}}:item)}));}}>{label}</button>)}</div></div>}
      {isSkill&&selectedSection.type==="enquiry_form"&&sectionTab==="layouts"&&<div className="skill-form-style-picker"><span>FORM APPEARANCE</span><div role="group" aria-label={isAcademy?"Admission form styles":"Enquiry form styles"}>{["minimal","modern","elegant","creative","corporate"].map(style=><button key={style} type="button" disabled={bioBusy} aria-pressed={selectedSection.props.formStyle===style} onClick={()=>{setPreviewDesign(null);setDocument(current=>({...current,sections:current.sections.map(item=>item.id===selectedSection.id?{...item,props:{...item.props,formStyle:style}}:item)}));}}>{humanizeLayout(style)}</button>)}</div></div>}
      {FORM_LIBRARY_ENABLED && sectionTab === "layouts" && ["enquiry_form", "universal_form"].includes(selectedSection.type) && <button type="button" className="ss-direct-form-add ss-direct-form-insert" disabled={!universalForms.some(form => canInsertUniversalForm(manifest, form, null))} onClick={() => openFormLibrary("add")}>＋ Add another form</button>}
      {sectionTab === "layouts" && selectedSection.type === "universal_form" && selectedUniversalForm ? <div className="ss-direct-form-layouts">
        <div className="ss-direct-rail-heading ss-direct-form-layouts__heading"><div><span>FORM SELECTED</span><small>{selectedUniversalForm.title} · the website preview stays visible until you choose to edit.</small></div><div className="ss-direct-form-actions"><button type="button" className="ss-direct-form-edit" onClick={() => setFormCustomizerOpen(true)}>Edit form</button>{FORM_LIBRARY_ENABLED && <button type="button" className="ss-direct-form-add" aria-label="Open form library" title="Open form gallery" onClick={() => openFormLibrary("replace")}>Change form</button>}</div></div>
      </div> : null}
      {sectionTab === "layouts" && (designs.length ? <div className="ss-direct-rail-wrap">
        <div className="ss-direct-rail-heading"><span>CHOOSE A LAYOUT</span><div className="ss-direct-rail-heading__actions"><small className="qc-layout-count">{layoutSelectionLabel(designs, activeDesignId)}</small><button type="button" className="ss-direct-rail-nav" aria-label="Previous layout" disabled={bioBusy || !layoutBrowseTarget(designs, activeDesignId, -1)} onClick={() => browseLayout(-1)}>‹</button><button type="button" className="ss-direct-rail-nav" aria-label="Next layout" disabled={bioBusy || !layoutBrowseTarget(designs, activeDesignId, 1)} onClick={() => browseLayout(1)}>›</button>{FORM_LIBRARY_ENABLED && selectedSection.type === "enquiry_form" ? <button type="button" className="ss-direct-form-add" aria-label="Open form library" title="Open form library" onClick={() => openFormLibrary("replace")}>Change form</button> : null}</div></div>
        <p className="qc-layout-instruction">Choose a layout to preview it. Apply layout keeps the design in your draft; saving is separate.</p>
        <div className="ss-direct-rail" ref={railRef}  role="group" aria-label={labelFor(selectedSection) + " design variations"}>
          {designs.map((design, index) => <button type="button" key={design.id} data-design-id={design.id} className={"ss-direct-design" + (activeDesignId === design.id ? " is-active" : "") + (committedDesignId === design.id ? " is-current" : "")} aria-pressed={activeDesignId === design.id} disabled={bioBusy} onKeyDown={event => { if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return; const offset = layoutBrowseOffset(designs, design.id, event.key); if (offset !== null) { event.preventDefault(); browseLayout(offset, design.id); } }} onClick={() => previewDesignOption(design.id)}>
            {isSkill?<ActualLayoutCover Renderer={Renderer} document={document} section={selectedSection} designId={design.id} applyPreset={applyManifestDesign} manifest={manifest} assetUrls={assetUrls} showSampleImages={showSampleImages}/>:<ActualLayoutCover Renderer={Renderer} document={document} section={selectedSection} designId={design.id} applyPreset={isBio?undefined:applyManifestDesign} makePreviewDocument={isBio?bioStackCoverDocument:undefined} manifest={manifest} assetUrls={assetUrls} showSampleImages={showSampleImages}/> }
            <span className="ss-direct-design-meta"><small>{String(index + 1).padStart(2, "0")} · {design.category}</small><strong>{design.name}</strong><em>{design.description}</em></span>
            <span className="ss-direct-design-action">{committedDesignId === design.id ? "✓ Applied" : previewDesign?.sectionId === selectedSection.id && previewDesign.designId === design.id ? "Preview selected" : "Preview layout"}</span>
          </button>)}
        </div>
        <div className="ss-direct-layout-confirm"><span role="status" data-layout-state={activeDesignId === committedDesignId ? "applied" : "preview"}>{activeDesignId === committedDesignId ? "Current layout is applied" : "Preview only — your saved layout is unchanged"}</span><button type="button" onClick={() => setPreviewDesign(null)} disabled={bioBusy || activeDesignId === committedDesignId}>Cancel preview</button><button type="button" onClick={() => applySelectedDesign(activeDesignId)} disabled={bioBusy || activeDesignId === committedDesignId}>Apply layout</button></div>
      </div> : <div className="ss-direct-coming-soon"><strong>{selectedSection.type === "universal_form" ? "Use Edit form to customize fields and appearance." : "This section has a fixed layout. Use Manage section for other options."}</strong></div>)}
      {selectedSection.type === "carousel" ? <button type="button" className="ss-direct-carousel-manage" onClick={() => setCarouselManagerOpen((open) => !open)}>{carouselManagerOpen ? "Close carousel controls" : "Manage carousel content and slides"}</button> : null}
      {selectedSection.type === "carousel" && carouselManagerOpen ? <StackModeCarouselManager section={selectedSection} setDocument={setDocument} assetUrls={assetUrls} onUploadImage={onUploadImage} onAssetUploaded={onAssetUploaded} onDone={() => setCarouselManagerOpen(false)} /> : null}
      {sectionTab === "manage" && <div className="ss-direct-context-tools" aria-label="Section tools">
        <p className="ss-section-manage-hint">Move this section repeatedly with the arrows. Select Done when its position is right.</p>
        <button type="button" onClick={() => moveSelectedSection(-1)} disabled={bioBusy || (flowManage?!flowManage.canMoveUp:["header", "footer"].includes(selectedSection.type) || sections.filter((item) => !["header", "footer"].includes(item.type)).findIndex((item) => item.id === selectedSection.id) <= 0)}>↑ Move up</button>
        <button type="button" onClick={() => moveSelectedSection(1)} disabled={bioBusy || (flowManage?!flowManage.canMoveDown:["header", "footer"].includes(selectedSection.type) || sections.filter((item) => !["header", "footer"].includes(item.type)).findIndex((item) => item.id === selectedSection.id) === sections.filter((item) => !["header", "footer"].includes(item.type)).length - 1)}>↓ Move down</button>
        <button type="button" disabled={bioBusy||Boolean(flowManage&&!(selectedSection.enabled===false?flowManage.canRestore:flowManage.canHide))} onClick={() => { setDocument((current) => flowManage?changeFlowSectionVisibility(current,manifest,selectedSection.id,selectedSection.enabled===false):({ ...current, sections: current.sections.map((item) => item.id === selectedSection.id ? { ...item, enabled: item.enabled === false } : item) })); returnToPage(); }}>{selectedSection.enabled === false ? "Show" : "Hide"}</button>{flowManage&&!flowManage.required&&flowManage.links.length>0&&<p>Change links from other visible sections before hiding or removing this section.</p>}
        <button type="button" onClick={() => { const definition = manifest?.sections?.find((item) => item.type === selectedSection.type); if (definition?.required) return; if (!window.confirm("Remove " + labelFor(selectedSection) + " from your website? You can undo this change in Easy Editing before saving.")) return; setDocument((current) => flowManage?removeFlowSection(current,manifest,selectedSection.id):({ ...current, sections: current.sections.filter((item) => item.id !== selectedSection.id) })); returnToPage(); }} disabled={bioBusy||(flowManage?!flowManage.canRemove:manifest?.sections?.find((item) => item.type === selectedSection.type)?.required === true)}>Remove section</button>
        <button type="button" className="ss-section-manage-done" disabled={bioBusy} onClick={returnToPage}>Done</button>
      </div>}
    </section> : bioToolOpen ? <section className="ss-direct-context-menu bio-tool-dock" aria-label={isAcademy?"SkillBridge customization tools":isSkill?"Business customization tools":"BioStudio customization tools"}><div className="ss-direct-context-head"><div className="ss-direct-context-title"><span className="ss-direct-context-kicker">CREATIVE STUDIO</span><strong>{bioPanel.startsWith("product:")?(isAcademy?"Course details":isSkill?"Service details":"Product details"):({styles:"Website styles",colours:"Colours and typography",products:isAcademy?"Your courses":isSkill?"Your services":"Your products",settings:isAcademy?"Academy settings":"Business settings"}[bioPanel]||"Customize")}</strong></div><button type="button" className="ss-direct-context-close" disabled={bioBusy} onClick={()=>{setPreviewDesign(null);bioNav.home();}} aria-label="Close tool">×</button></div>{flowDesignEnabled&&(bioPanel==="products"||bioPanel.startsWith("product:"))?<FlowItemManager document={document} setDocument={setDocument} assetUrls={assetUrls} panel={bioPanel} navigate={bioNav.navigate} back={bioNav.back} manifest={manifest} {...bioTools}/>:isSkill?<SkillStackTools document={flowDesignOpen?flowCandidate:document} setDocument={flowDesignOpen?stageFlowDesign:setDocument} assetUrls={assetUrls} panel={bioPanel} navigate={bioNav.navigate} back={bioNav.back} Renderer={Renderer} manifest={manifest} {...bioTools}/>:<BioStackTools document={flowDesignOpen?flowCandidate:document} setDocument={flowDesignOpen?stageFlowDesign:setDocument} assetUrls={assetUrls} panel={bioPanel} navigate={bioNav.navigate} back={bioNav.back} Renderer={Renderer} manifest={manifest} {...bioTools}/>} {flowDesignOpen?<div className="flow-design-actions"><p role="status">{flowCompare?"Showing previously applied design":flowChanged?"Preview only · Apply to keep this look":"Current draft design"}</p><div className="flow-design-compare"><button type="button" disabled={bioBusy||!flowChanged} aria-pressed={flowCompare} onClick={()=>setFlowCompare(value=>!value)}>{flowCompare?"Show new look":"Before & after"}</button><button type="button" disabled={bioBusy||!bioTools?.onSaveLook} onClick={saveFlowLook}>{bioTools?.savedLook&&flowLookEqual(bioTools.savedLook,captureFlowLook(manifest.packageId,flowCandidate))?"Look saved":"Save this look"}</button>{bioTools?.savedLook&&<button type="button" disabled={bioBusy} onClick={restoreSavedFlowLook}>Restore saved look</button>}</div><small>Saved look is available during this editing session. Text, photos, forms and items are not copied. Leaving Design discards unapplied changes.</small><div className="flow-design-confirm"><button type="button" disabled={bioBusy||!flowChanged} onClick={cancelFlowDesign}>Cancel</button><button type="button" disabled={bioBusy||!flowChanged} onClick={applyFlowDesign}>Apply design</button></div></div>:!bioPanel.startsWith("product:")&&<div className="ss-tool-finish"><small>{bioPanel==="styles"||bioPanel==="colours"?"Design changes are applied to your draft.":"Keep your changes in the draft."}</small><button type="button" disabled={bioBusy} onClick={()=>{setPreviewDesign(null);bioNav.back();}}>Done</button></div>}</section> : isBio ? <div className="bio-ps5-home-hint">Tap any website section to change its layout</div> : <div className="ss-direct-idle-hint" aria-live="polite"><span className="ss-direct-idle-dot"/> Tap any part of your website to customize it</div>}
    {isBio&&(bioTools?.busy||bioTools?.recoveryWarning||bioTools?.isDirty)&&<div className="bio-recovery-status" role="status">{bioTools.busy?(bioTools.saving?"Saving draft…":"Preparing photo…"):bioTools.recoveryWarning||bioTools.flowStatus||(bioTools.recoveryProtected?"Draft protected on this tab · Save to account in Easy Editing":"Unsaved changes · Save in Easy Editing")}</div>}
    {isBio&&<nav className="bio-ps5-dock" aria-label="Creative Studio tools">{[["styles","Design",LayoutTemplate],["colours","Colours",Palette],["products",isAcademy?"Courses":isSkill?"Services":"Products",ShoppingBag],["settings","Settings",Settings]].map(([id,label,Icon])=><button type="button" key={id} disabled={bioBusy} data-tool={id} aria-pressed={bioPanel===id||(id==="products"&&bioPanel.startsWith("product:"))} onClick={()=>openBioTool(id)}><Icon size={22}/><span>{label}</span></button>)}<div className="bio-ps5-history"><button type="button" onClick={()=>{setPreviewDesign(null);bioTools?.undo?.();}} disabled={bioBusy||!bioTools?.canUndo}>Undo</button><button type="button" onClick={()=>{setPreviewDesign(null);bioTools?.redo?.();}} disabled={bioBusy||!bioTools?.canRedo}>Redo</button></div></nav>}
    {formCustomizerOpen && selectedSection?.type === "universal_form" ? <div className="ss-form-customizer-backdrop" role="presentation" onClick={() => setFormCustomizerOpen(false)}>
      <section className="ss-form-customizer" role="dialog" aria-modal="true" aria-labelledby="ss-form-customizer-title" onClick={(event) => event.stopPropagation()}>
        <header className="ss-form-customizer__header"><div><span>FORM CUSTOMIZER</span><h2 id="ss-form-customizer-title">{selectedUniversalForm?.title || "Edit form"}</h2><small>Changes update the form preview as you edit.</small></div><button type="button" onClick={() => setFormCustomizerOpen(false)} aria-label="Close form customizer">Done</button></header>
        <div className="ss-form-customizer__body"><UniversalFormAdvancedSettings section={selectedSection} onChange={(formConfig) => setDocument((current) => ({ ...current, sections: current.sections.map((item) => item.id === selectedSection.id ? { ...item, props: { ...item.props, formConfig: JSON.stringify(formConfig) } } : item) }))} /></div>
      </section>
    </div> : null}
  </main>;
}
