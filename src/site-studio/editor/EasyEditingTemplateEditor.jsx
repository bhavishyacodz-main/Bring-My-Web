/* eslint @next/next/no-img-element: "off" -- dynamic user-upload and preview URLs require native img rendering. */
import { buildSamplePreview, supportsSampleContent } from "../../features/templates/sample-preview.js";
import { ThemeToggleButton } from "../../features/theme/theme-control";
import {CREATIVE_PACKAGES,creativeCropRatio} from "../packages/business-creative-presets.js";
import {SKILL_PACKAGE} from "../packages/skillbridge-education/design-presets.js";
import {bioTabStorage,writeBioRecovery,clearBioRecovery} from "../packages/bio-studio/draft-recovery.js";
import dynamic from "next/dynamic";
import {useBioPanelNavigation} from "../packages/bio-studio/useBioPanelNavigation.js";
import {bioFrameRatio} from "../packages/bio-studio/crop-geometry.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { validateSiteDocument } from "../schema/validate-site-document.js";
import { useSimpleEditorDocument } from "./useSimpleEditorDocument.js";
import { createUniversalSimpleEditingManifest } from "./simple-editor-manifest-adapter.js";
import { resolveSimpleEditorPreviewSelection } from "./simple-editor-preview-selection.js";
import {
  addSimpleEditorCollectionItem,
  moveSimpleEditorCollectionItem,
  removeSimpleEditorCollectionItem,
  updateSimpleEditorCollectionItem
} from "./simple-editor-collections.js";






import { getEditorSaveFailureMessage } from "./save-error-message.js";
import { editorStatusState } from "./editor-status.mjs";
import {isDraftRevisionConflict} from "../drafts/draft-service.js";
import {canAutoSave,flowSaveStatus,readFlowContext,writeFlowContext,readConflictCopy,restoreEditorViewport,clearFlowContext} from "./flow-reliability.js";


import {shouldStartGuided,applyGuidedAnswer,applyGuidedPalette,guidedPalettes,guidedCurrentPalette,canReopenGuidedStudio,finishGuidedSetup} from "./guided-studio.js";
import {getSmartStartSteps} from "./smart-start.js";


import {publishReview,sessionChangeSummary} from "./flow-publishing.js";
import {updateSkillForm} from "../packages/skillbridge-education/flow-form.js";
import {flowSectionState,flowSectionRowState,moveFlowSection,changeFlowSectionVisibility} from "./flow-sections.js";
import {brandFooterMatch,updateFlowBrand,contentShortcuts} from "./flow-content.js";

import SampleReviewNotice from "./SampleReviewNotice.jsx";
import EditorPreviewMode from "./EditorPreviewMode.jsx";
import {LayoutTemplate,Save,Globe,PenLine,Layers,Eye,EyeOff,Monitor,Tablet,Smartphone,Dumbbell,Check,X,Lock,ChevronDown,ChevronRight,Undo2,Redo2} from "lucide-react";
import { readEasyEditingPath } from "./easy-editing-paths.js";
import { getImageOptimizationProfile, MAX_IMAGE_INPUT_BYTES, optimizeImageFile } from "../../features/templates/image-optimization";
import { detectImageTransparency } from "../../features/templates/image-transparency.js";
const IMAGE_INPUT_LIMIT_MIB = Math.round((MAX_IMAGE_INPUT_BYTES / (1024 * 1024)) * 100) / 100;
const ImageStudio = dynamic(() => import("./ImageStudio.jsx"), { ssr: false });
const FlowFormEditor = dynamic(() => import("./FlowFormEditor.jsx"), { ssr: false });
const GuidedStudio = dynamic(() => import("./GuidedStudio.jsx"), { ssr: false, loading: () => <section aria-label="Website setup" role="status">Loading guided experience…</section> });
const FlowCustomerView = dynamic(() => import("./FlowCustomerView.jsx"), { ssr: false });
const FlowPublishReview = dynamic(() => import("./FlowPublishReview.jsx"), { ssr: false });
const StackModeDirectWorkspace = dynamic(() => import("./StackModeDirectWorkspace.jsx"), { ssr: false });


class StackModeErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <main className="ss-direct-workspace ss-direct-error" role="alert">
        <section className="ss-direct-error-card">
          <span>STACK MODE</span>
          <h1>Stack Mode couldn&apos;t open</h1>
          <p>The editor caught a loading error instead of leaving you on a blank page. Your website draft has not been changed.</p>
          <details>
            <summary>Technical details</summary>
            <pre>{String(this.state.error?.message || this.state.error)}</pre>
          </details>
          <div>
            <button type="button" onClick={() => this.setState({ error: null })}>Try again</button>
            <button type="button" onClick={this.props.onClose}>Return to Easy Editing</button>
          </div>
        </section>
      </main>;
    }
    return this.props.children;
  }
}

const FORBIDDEN = new Set(["__proto__", "prototype", "constructor"]);

function writePath(value, path, nextValue) {
  const parts = String(path || "").replace(/^props\./, "").split(".");
  if (!parts.length || parts.some((part) => !part || FORBIDDEN.has(part))) throw new Error("This field path is not safe to edit.");
  const update = (current, index) => {
    const key = parts[index];
    if (index === parts.length - 1) return { ...current, [key]: nextValue };
    return { ...current, [key]: update(current?.[key] && typeof current[key] === "object" ? current[key] : {}, index + 1) };
  };
  return update(value || {}, 0);
}
const humanize = (value = "") => String(value).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
function imageFrameRatio(packageId, document, sectionType, path) {
  const fieldPath = String(path || "");
  const fieldParts = fieldPath.split(".").filter(Boolean);
  const fieldId = fieldParts[fieldParts.length - 1] || "";
  const matchingSections = Array.isArray(document?.sections) ? document.sections.filter(item => item?.type === sectionType) : [];
  const section = matchingSections.length === 1 ? matchingSections[0] : null;
  if (sectionType === "header" || fieldId === "logoAssetId" || fieldId === "faviconAssetId") return 1;
  if (fieldId === "bannerAssetId" || fieldId === "backgroundAssetId") return 16 / 9;
  if (packageId === "tpl_gym_membership_manager_v1" && sectionType === "hero" && fieldPath === "props.heroImageAssetId" && section?.props?.imageStyle === "cutout") return 3 / 4;
  if (packageId === "tpl_biostudio_v1") return bioFrameRatio(document, sectionType, fieldPath, section?.id);
  if (sectionType === "products") return 1;
  if (sectionType === "services") return 4 / 3;
  if (["trainerAssetId", "athleteAssetId", "portraitAssetId"].includes(fieldId)) return 3 / 4;
  return creativeCropRatio(document, sectionType, fieldPath);
}
function imageInitialMode(packageId, document, sectionType, path) {
  const section = document?.sections?.find(item => item?.type === sectionType);
  const fieldParts = String(path || "").split(".").filter(Boolean);
  const fieldId = fieldParts[fieldParts.length - 1] || "";
  return sectionType === "header" || ["logoAssetId", "faviconAssetId", "trainerAssetId", "athleteAssetId", "portraitAssetId"].includes(fieldId) ||
    (packageId === "tpl_gym_membership_manager_v1" && sectionType === "hero" && section?.props?.imageStyle === "cutout") ? "fit" : "fill";
}
function imageInitialPositionY(packageId, document, sectionType) {
  const section = document?.sections?.find(item => item?.type === sectionType);
  return packageId === "tpl_gym_membership_manager_v1" && sectionType === "hero" && section?.props?.imageStyle === "cutout" ? 1 : 0.5;
}


function ImageAssetField({ field, value, id, assetUrls, uploading, uploadStage, uploadDisabled, editingDisabled, onChange, onUpload, onAdjust, locationLabel }) {
  const src = value ? assetUrls[value] : "";
  const [imageState, setImageState] = useState(src ? "loading" : "unavailable");
  const [imageInfo, setImageInfo] = useState("");
  const [retry, setRetry] = useState(0);
  const [altText,setAltText]=useState("");
  const [altTextId,setAltTextId]=useState(id);
  if(altTextId!==id){setAltTextId(id);setAltText("");}
  const [imageSource,setImageSource]=useState(src);
  if(imageSource!==src){setImageSource(src);setImageState(src ? "loading" : "unavailable");setImageInfo("");}
  const label = String(field.label || "");
  const uploadLabel = /logo/i.test(label) ? (value ? "Replace logo" : "Upload logo")
    : /trainer|coach|athlete|portrait/i.test(label) ? (value ? "Replace trainer photo" : "Upload trainer photo")
    : (value ? "Replace website photo" : "Upload website photo");
  return <div className="easy-editing__image-control">
    <input className="easy-editing__file-input" id={id} type="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-label={uploadLabel} onChange={event=>onUpload(event,altText)} disabled={uploading || uploadDisabled || editingDisabled}/>
    <label className="easy-editing__upload-button" htmlFor={id}>{uploadLabel}</label>
    <label className="easy-editing__alt-text-label" htmlFor={id+"-alt-text"}>Photo description (optional)</label>
    <input className="easy-editing__alt-text" id={id+"-alt-text"} type="text" value={altText} maxLength={500} placeholder="Describe what this photo shows" onChange={event=>setAltText(event.target.value)} disabled={uploading||uploadDisabled||editingDisabled}/>
    <small className="easy-editing__note">This description is saved with the image when you upload or adjust it. Changing this text alone does not save it.</small>
    <small className="easy-editing__note">{"Upload a photo up to " + IMAGE_INPUT_LIMIT_MIB + " MiB. We’ll automatically optimize it for your website."}</small>
    <details className="easy-editing__image-help"><summary>Supported photo formats and tips</summary><p>Use JPEG, PNG, WebP or AVIF. Maximum original file size: {IMAGE_INPUT_LIMIT_MIB} MiB. Very large images are resized for the selected website area. HEIC files need to be converted to JPEG or PNG first.</p></details>
    {locationLabel && <small className="easy-editing__note">Appears on: {locationLabel}</small>}
    {uploading && <small role="status">{uploadStage || "Preparing photo…"}</small>}
    {value && src && <><small className="easy-editing__note">Current photo</small><img key={String(retry) + ":" + src} src={src} alt={altText.trim() || (field.label || "Selected photo") + " preview"} onLoad={event => { const image = event.currentTarget; setImageInfo(image.naturalWidth + " × " + image.naturalHeight + " px"); setImageState("loaded"); }} onError={() => setImageState("failed")}/>{imageState === "loaded" && <small className="easy-editing__note">Resolution: {imageInfo}. {Math.max(...imageInfo.split(" × ").map(value => Number.parseInt(value, 10) || 0)) < 640 ? "This photo may look soft in large website frames." : "Your changes appear in the website preview."} Save your website to keep changes.</small>}{imageState === "failed" && <div role="alert"><small>The photo preview could not be loaded. Your saved image reference is unchanged.</small><button type="button" className="easy-editing__text-button" disabled={uploading || uploadDisabled} onClick={() => { setImageState("loading"); setRetry(value => value + 1); }}>Retry loading photo</button></div>}</>}
    {value && !src && <small className="easy-editing__note" role="status">The photo preview is not available yet. Your saved image reference is unchanged.</small>}
    {value && src && imageState === "loaded" && <button type="button" className="easy-editing__secondary" disabled={uploading || uploadDisabled || editingDisabled} onClick={()=>onAdjust(altText)}>Adjust photo</button>}
    {value && <><button type="button" className="easy-editing__text-button" disabled={uploading || uploadDisabled || editingDisabled} onClick={() => onChange("")}>Remove photo</button><small className="easy-editing__note">This removes the photo from the website preview. Use Undo to restore it before saving.</small></>}
  </div>;
}

function isUploadingField(identity, sectionType, path, itemId = null, itemFieldId = null) {
  if (!identity || identity.sectionType !== sectionType || identity.path !== path) return false;
  if (itemId === null || itemId === undefined) return !identity.itemId;
  return identity.itemId === itemId && identity.itemFieldId === itemFieldId;
}

function EasyField({ field, value, id, assetUrls, uploading, uploadingIdentity = null, uploadStage = "", uploadDisabled = false, editingDisabled = false, onChange, onUpload, onUploadCollection, onAdjust, onAdjustCollection, locationLabel = "" }) {
  const control = field.control || "text";
  if (control === "toggle") return <label className="easy-editing__toggle"><input id={id} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} disabled={editingDisabled}/><span>Enabled</span></label>;
  if (control === "color") return <input id={id} type="color" value={/^#[0-9a-f]{6}$/i.test(value || "") ? value : "#ffffff"} onChange={(event) => onChange(event.target.value)} disabled={editingDisabled}/>;
  if (control === "image-asset") return <ImageAssetField field={field} value={value} id={id} assetUrls={assetUrls} uploading={uploading} uploadStage={uploadStage} uploadDisabled={uploadDisabled} editingDisabled={editingDisabled} onChange={onChange} onUpload={onUpload} onAdjust={onAdjust} locationLabel={locationLabel}/>;
  if (control === "select") return <select id={id} value={value ?? ""} onChange={(event) => onChange(event.target.value)} disabled={editingDisabled}><option value="">Choose an option</option>{(field.options || field.enum || []).map((option) => <option key={typeof option === "string" ? option : option.value} value={typeof option === "string" ? option : option.value}>{typeof option === "string" ? option : option.label}</option>)}</select>;
  if (control === "multi-select") return <div className="easy-editing__multi-select" role="group" aria-label={field.label || "Choose items"}>{(field.options || []).map((option) => { const optionValue=typeof option==="string"?option:option.value; const optionLabel=typeof option==="string"?option:option.label; const selected=Array.isArray(value)&&value.includes(optionValue); return <label key={optionValue}><input type="checkbox" checked={selected} disabled={editingDisabled} onChange={(event)=>onChange(event.target.checked?[...(Array.isArray(value)?value:[]),optionValue]:(Array.isArray(value)?value:[]).filter(item=>item!==optionValue))}/><span>{optionLabel}</span></label>; })}{!(field.options||[]).length?<small className="easy-editing__note">Add training services before choosing which ones to show on your home page.</small>:null}</div>;
  if (control === "collection") {
    const definition = field.collection;
    if (!definition?.itemFields?.length || !Array.isArray(value)) return <p className="easy-editing__note">This list is kept as-is because its editing options are not available yet.</p>;
    return <div className="easy-editing__collection">
      {value.map((item, index) => <fieldset key={item?.[definition.idKey || "id"] || index}>
        <legend>{item?.[definition.titleField] || (definition.itemLabel || "Item") + " " + (index + 1)}</legend>
        {definition.itemFields.map((itemField) => <div className="easy-editing__field" key={itemField.id}><label htmlFor={id + "-" + item[definition.idKey || "id"] + "-" + itemField.id}>{itemField.label || humanize(itemField.id)}</label><EasyField field={itemField} value={readEasyEditingPath(item, itemField.path || itemField.id) ?? itemField.defaultValue ?? ""} id={id + "-" + item[definition.idKey || "id"] + "-" + itemField.id} assetUrls={assetUrls} uploading={isUploadingField(uploadingIdentity, uploadingIdentity?.sectionType, uploadingIdentity?.path, item[definition.idKey || "id"], itemField.id)} uploadingIdentity={uploadingIdentity} uploadStage={uploadStage} uploadDisabled={uploadDisabled} editingDisabled={editingDisabled} locationLabel={locationLabel} onChange={(nextValue) => onChange(updateSimpleEditorCollectionItem(value, definition, item[definition.idKey || "id"], itemField.id, nextValue))} onUpload={(event,altText) => onUploadCollection?.(event, item[definition.idKey || "id"], itemField.id, altText)} onAdjust={(altText) => onAdjustCollection?.(item[definition.idKey || "id"], itemField.id, readEasyEditingPath(item, itemField.path || itemField.id), altText)}/></div>)}
        <div className="easy-editing__collection-item-actions">
          <button type="button" className="easy-editing__text-button" aria-label={"Move " + (definition.itemLabel || "item") + " " + (index + 1) + " up"} onClick={() => onChange(moveSimpleEditorCollectionItem(value, definition, item[definition.idKey || "id"], -1))} disabled={editingDisabled || index === 0}>Move up</button>
          <button type="button" className="easy-editing__text-button" aria-label={"Move " + (definition.itemLabel || "item") + " " + (index + 1) + " down"} onClick={() => onChange(moveSimpleEditorCollectionItem(value, definition, item[definition.idKey || "id"], 1))} disabled={editingDisabled || index === value.length - 1}>Move down</button>
          <button type="button" className="easy-editing__text-button" onClick={() => onChange(removeSimpleEditorCollectionItem(value, definition, item[definition.idKey || "id"]))} disabled={editingDisabled || value.length <= (definition.minItems || 0)}>Remove item</button>
        </div>
      </fieldset>)}
      <button type="button" className="easy-editing__secondary" onClick={() => onChange(addSimpleEditorCollectionItem(value, definition))} disabled={editingDisabled || value.length >= (definition.maxItems || 20)}>＋ Add {definition.itemLabel || "item"}</button>
    </div>;
  }
  if (typeof value !== "string" && typeof value !== "number" && value != null) return <p className="easy-editing__note">This content is preserved. A matching safe control is not configured yet.</p>;
  const common = { id, value: value ?? "", maxLength: field.maxLength || 500, disabled: editingDisabled, onChange: (event) => onChange(control === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value) };
  if (control === "textarea") return <textarea {...common} rows={3}/>;
  if (control === "number") return <input {...common} type="number" min={field.min} max={field.max} step={field.step || 1}/>;
  if (control === "link") return <input {...common} type="url" placeholder="https://example.com"/>;
  if (["email", "tel"].includes(control)) return <input {...common} type={control}/>;
  if (control === "text" || !control) return <input {...common} type="text"/>;
  return <p className="easy-editing__note">This control is not available yet. Your content is unchanged.</p>;
}

export default function EasyEditingTemplateEditor({
  manifest, Renderer, templateName = "Website", initialDocument, initialAssetUrls = {}, assetUrlUpdates = {}, membershipPlans = /** @type {Array<{id:string,name:string,duration_months:number,price_inr:number}>} */ ([]), gymManagerHref = "",
  onUploadImage, onSave, onPublish, onExit, exitLabel = "Back", onDirtyChange, headerExtras=/** @type {import("react").ReactNode} */ (null), statusPanel=/** @type {import("react").ReactNode} */ (null), onWorkflowModeChange=/** @type {((visible: boolean) => void) | undefined} */ (undefined), validateForSave=/** @type {((document: import("../../features/templates/template-types").SiteDocument) => Array<{path:string,message:string,code:string}>) | undefined} */ (undefined), onValidationChange=/** @type {((valid: boolean) => void) | undefined} */ (undefined), recoveryScope="", recoveryRevision, recoveredDocument=/** @type {import("../../features/templates/template-types").SiteDocument | undefined} */ (undefined), recoveryStatus="none"
}) {
  const isBio=CREATIVE_PACKAGES.includes(manifest.packageId);
  const rentalGuidedEnabled = manifest.packageId === "tpl_rentanything_auto_v1";
  const gymGuidedEnabled = manifest.packageId === "tpl_gym_membership_manager_v1";
  const templateDesignEnabled = rentalGuidedEnabled || gymGuidedEnabled;
  const flowEnabled = manifest.packageId === "tpl_biostudio_v1" || manifest.packageId === SKILL_PACKAGE || templateDesignEnabled;
  const setupEnabled = flowEnabled;
  const [flowPreview, setFlowPreview] = useState(false);
  const [flowPublishReview,setFlowPublishReview]=useState(false);
  const [flowSectionFilter,setFlowSectionFilter]=useState("visible");
  const [expandedFlowSection,setExpandedFlowSection]=useState("");
  const [sectionSearchQuery,setSectionSearchQuery]=useState("");
  const [showAllValidationIssues,setShowAllValidationIssues]=useState(false);
  const [hiddenSectionUndo,setHiddenSectionUndo]=useState(null);
  const [setupExpanded,setSetupExpanded]=useState(true);
  const [gymServicesReviewOpen,setGymServicesReviewOpen]=useState(false);
  const gymServicesTriggerRef=useRef(null);
  const [flowSavedLook,setFlowSavedLook]=useState(null);
  const [syncBrandFooter,setSyncBrandFooter]=useState(false);
  const [smartStartDismissed,setSmartStartDismissed]=useState(()=>{try{return Boolean(recoveryScope&&bioTabStorage()?.getItem("bmw-smart-start-v1:"+recoveryScope)==="1");}catch{return false;}});
  const setSmartStartVisibility=visible=>{setSmartStartDismissed(!visible);try{if(recoveryScope){const storage=bioTabStorage();if(visible)storage?.removeItem("bmw-smart-start-v1:"+recoveryScope);else storage?.setItem("bmw-smart-start-v1:"+recoveryScope,"1");}}catch{}};
  const [recoveryWarning,setRecoveryWarning]=useState(recoveryStatus==="conflict"?"A newer saved draft exists. Older local edits were not automatically restored.":recoveryStatus==="invalid"||recoveryStatus==="unavailable"?"Local draft recovery is unavailable. Save changes before refreshing.":"");
  const [flowConflict,setFlowConflict]=useState(flowEnabled&&["conflict","invalid"].includes(recoveryStatus)?"stored":"");
  const conflictRef=useRef(flowConflict);
  useEffect(()=>{conflictRef.current=flowConflict;},[flowConflict]);
  const [flowSaveFailed,setFlowSaveFailed]=useState(false);
  const [flowOnline,setFlowOnline]=useState(()=>typeof navigator==="undefined"||navigator.onLine!==false);
  useEffect(()=>{const update=()=>setFlowOnline(navigator.onLine!==false);window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);};},[]);
  const revisionRef=useRef(recoveryRevision);
  useEffect(()=>{if(Number.isSafeInteger(recoveryRevision)&&recoveryRevision>=1&&(!Number.isSafeInteger(revisionRef.current)||recoveryRevision>revisionRef.current))revisionRef.current=recoveryRevision;},[recoveryRevision]);
  const { document, savedDocument, setDocument, isDirty, markSaved, canUndo, canRedo, undo, redo } = useSimpleEditorDocument(initialDocument,{recoveredDocument:flowEnabled?recoveredDocument:undefined,onChange:flowEnabled&&recoveryScope?state=>{if(conflictRef.current==="stored")return;const ok=state.isDirty?writeBioRecovery(bioTabStorage(),recoveryScope,revisionRef.current,state.document):clearBioRecovery(bioTabStorage(),recoveryScope);setRecoveryWarning(ok?"":"Local recovery is unavailable. Save changes before refreshing.");}:undefined});
  const [resumeContext,setResumeContext]=useState(()=>flowEnabled?readFlowContext(bioTabStorage(),recoveryScope,recoveredDocument||initialDocument):null);
  const [guidedOpen,setGuidedOpen]=useState(()=>setupEnabled&&!smartStartDismissed&&!recoveredDocument&&!resumeContext&&recoveryStatus==="none"&&shouldStartGuided(manifest.packageId,initialDocument,manifest));
  const editingContract = useMemo(() => createUniversalSimpleEditingManifest(manifest, initialDocument), [manifest, initialDocument]);
  const [previewDevice,setPreviewDevice]=useState(()=>{
    if(["desktop","tablet","mobile"].includes(resumeContext?.device))return resumeContext.device;
    return typeof window!=="undefined"&&window.matchMedia?.("(max-width: 760px)").matches?"mobile":"auto";
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(null);
  const flowBusy = saving || Boolean(uploading);
  const [uploadStage, setUploadStage] = useState("");
  const [pendingImageRetry, setPendingImageRetry] = useState(null);
  const imageProcessingControllerRef = useRef(null);
  const originalImageFilesRef = useRef(new Map());
  const rememberOriginalImageSource = (assetId, file) => {
    if (!assetId || !file) return;
    const sources = originalImageFilesRef.current;
    sources.delete(assetId);
    sources.set(assetId, file);
    let totalBytes = [...sources.values()].reduce((sum, item) => sum + item.size, 0);
    while (sources.size > 2 || totalBytes > 40 * 1024 * 1024) {
      const oldestKey = sources.keys().next().value;
      if (!oldestKey) break;
      totalBytes -= sources.get(oldestKey)?.size || 0;
      sources.delete(oldestKey);
    }
  };
  const optimizePreparedImage = async (file, profile) => {
    const controller = new AbortController();
    imageProcessingControllerRef.current = controller;
    try { return await optimizeImageFile(file, profile, { alreadyCropped: true, signal: controller.signal }); }
    finally { if (imageProcessingControllerRef.current === controller) imageProcessingControllerRef.current = null; }
  };
  const bioNav = useBioPanelNavigation(isBio,recoveryScope,document,saving||Boolean(uploading));
  const bioCustomizing = isBio && Boolean(bioNav.panel);
  useEffect(()=>{onWorkflowModeChange?.(!(guidedOpen||flowPreview||flowPublishReview||bioCustomizing||Boolean(flowConflict)));},[onWorkflowModeChange,guidedOpen,flowPreview,flowPublishReview,bioCustomizing,flowConflict]);
  const [introOpen,setIntroOpen]=useState(false);
  const [tourStep,setTourStep]=useState(0);
  const finishTour=()=>{setTourStep(0);setIntroOpen(false);try{window.localStorage.setItem("bmw-creative-intro-v1","1");}catch{}};
  const finishIntro=(device)=>{if(device)setPreviewDevice(device);setIntroOpen(false);if(device)setTourStep(1);else finishTour();};
  useEffect(()=>{let active=true;Promise.resolve().then(()=>{if(!active)return;if(tourStep===1&&bioCustomizing)setTourStep(2);if(tourStep===3&&!bioCustomizing)setTourStep(4);});return()=>{active=false;};},[tourStep,bioCustomizing]);

  const [assetUrls, setAssetUrls] = useState(() => ({ ...initialAssetUrls }));
  const effectiveAssetUrls = useMemo(() => ({ ...assetUrls, ...(assetUrlUpdates || {}) }), [assetUrls, assetUrlUpdates]);
  const [showSampleImages, setShowSampleImages] = useState(false);
  const display = useMemo(() => buildSamplePreview(manifest.packageId, document, effectiveAssetUrls, showSampleImages), [manifest.packageId, document, effectiveAssetUrls, showSampleImages]);
  const [selection, setSelection] = useState(null);
  const [previewAnchor, setPreviewAnchor] = useState(null);
  const previewRootRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelCloseDialogOpen,setPanelCloseDialogOpen]=useState(false);
  const panelCloseTriggerRef=useRef(null);
  const [stackModeOpen, setStackModeOpen] = useState(false);
  const [panelMode, setPanelMode] = useState("element");
  const rentalDesignPanelEnabled=panelMode==="design"&&rentalGuidedEnabled;
  const gymDesignPanelEnabled=panelMode==="design"&&gymGuidedEnabled;
  const [stackSectionType, setStackSectionType] = useState("");
  const [panelOffset, setPanelOffset] = useState({ x: 0, y: 0 });
  const panelElementRef = useRef(null);
  const exitDialogTriggerRef = useRef(null);
  const recoveryDialogTriggerRef = useRef(null);
  const designPaletteBeforeOpenRef=useRef(null);
  const dragRef = useRef(null);
  const selectedNodeRef = useRef(null);
  // React state updates are deferred; reserve the shared operation synchronously.
  const operationRef = useRef(false);
  const [imageStudioRequest, setImageStudioRequest] = useState(null);
  const imageStudioResolverRef = useRef(null);
  const requestImageAdjustment = useCallback((file, ratio, initialMode, initialPositionY = 0.5, sourceUrl = "", profileMaxLongEdge = 1600) => new Promise(resolve => {
    imageStudioResolverRef.current = resolve;
    setImageStudioRequest({ file, sourceUrl, ratio, initialMode, initialPositionY, profileMaxLongEdge });
  }), []);
  const finishImageAdjustment = useCallback(file => {
    const resolve = imageStudioResolverRef.current;
    imageStudioResolverRef.current = null;
    setImageStudioRequest(null);
    resolve?.(file || null);
  }, []);
  const panelHistoryRef = useRef(false);
  const panelHistoryDepthRef = useRef(0);
  const panelReturnModeRef = useRef("sections");
  const [panelReturnMode, setPanelReturnMode] = useState("sections");
  const publishReturnStateRef = useRef(null);
  const panelOpenerRef = useRef(null);
  const rememberPanelOpener = () => {
    if (panelOpen) return;
    const active = window.document.activeElement;
    panelOpenerRef.current = active instanceof HTMLElement ? active : null;
  };
  const restorePanelFocus = useCallback(() => {
    const opener = panelOpenerRef.current;
    panelOpenerRef.current = null;
    if (opener?.isConnected && typeof opener.focus === "function") window.requestAnimationFrame(() => opener.focus());
  }, []);
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  useEffect(() => {
    if (panelCloseDialogOpen) return;
    const trigger = panelCloseTriggerRef.current; panelCloseTriggerRef.current = null;
    if (trigger?.isConnected) window.requestAnimationFrame(() => trigger.focus());
  }, [panelCloseDialogOpen]);
  const [storedConflictDialogOpen, setStoredConflictDialogOpen] = useState(false);
  useEffect(() => {
    if (gymServicesReviewOpen) return;
    const trigger = gymServicesTriggerRef.current; gymServicesTriggerRef.current = null;
    if (trigger?.isConnected) window.requestAnimationFrame(() => trigger.focus());
  }, [gymServicesReviewOpen]);
  useEffect(() => {
    if (exitDialogOpen) return;
    const trigger = exitDialogTriggerRef.current; exitDialogTriggerRef.current = null;
    if (trigger?.isConnected) window.requestAnimationFrame(() => trigger.focus());
  }, [exitDialogOpen]);
  useEffect(() => {
    if (storedConflictDialogOpen) return;
    const trigger = recoveryDialogTriggerRef.current; recoveryDialogTriggerRef.current = null;
    if (trigger?.isConnected) window.requestAnimationFrame(() => trigger.focus());
  }, [storedConflictDialogOpen]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [hiddenSectionDocument,setHiddenSectionDocument]=useState(document);
  if(hiddenSectionDocument!==document){
    setHiddenSectionDocument(document);
    if (hiddenSectionUndo && JSON.stringify(document) !== hiddenSectionUndo.afterSerialized) setHiddenSectionUndo(null);
  }
  const issues = useMemo(() => validateForSave ? validateForSave(document) : validateSiteDocument(document, manifest), [document, manifest, validateForSave]);
  useEffect(() => { onValidationChange?.(issues.length === 0); }, [issues.length, onValidationChange]);
  const sectionDefinitions = editingContract.sections || [];
  const quickContent=useMemo(()=>flowEnabled?contentShortcuts(manifest.packageId,document,editingContract.sections):[],[flowEnabled,manifest.packageId,document,editingContract]);
  const footerCanSync=flowEnabled&&Boolean(brandFooterMatch(manifest.packageId,document));
  const sectionLabels = useMemo(() => new Map((manifest.showcase?.slides || []).map((item) => [item.sectionType, item.label])), [manifest]);
  const labelForSection = (definition) => sectionLabels.get(definition.type) || humanize(definition.type);
  const selectedSection = document.sections.find((section) => section.type === selection?.sectionType);
  const selectedDefinition = sectionDefinitions.find((section) => section.type === selection?.sectionType);
  const selectedField = selectedDefinition?.editor?.find((field) => field.id === selection?.fieldId);
  const selectedCollection = selectedField?.control === "collection" && selectedSection
    ? (readEasyEditingPath(selectedSection, selectedField.path) ?? selectedField.defaultValue ?? [])
    : null;
  const collectionIdKey = selectedField?.collection?.idKey || "id";
  const selectedItem = Array.isArray(selectedCollection)
    ? selectedCollection.find((item) => item?.[collectionIdKey] === selection?.itemId)
    : null;
  const selectedItemField = selectedField?.collection?.itemFields?.find((field) => field.id === selection?.itemFieldId);
  const activeElementField = selectedItemField || selectedField;
  const selectedPreviewPath = selectedItemField && selectedField?.path
    ? selectedField.path + ".@" + selection?.itemId + "." + (selectedItemField.path || selectedItemField.id)
    : selectedField?.path;
  useEffect(() => {
    const root = previewRootRef.current;
    if (!panelOpen || panelMode !== "element" || !selection || !selectedPreviewPath || !root) { setPreviewAnchor(null); return; }
    const target = Array.from(root.querySelectorAll("[data-av-path]")).find(node => {
      if (node.getAttribute("data-av-path") !== selectedPreviewPath) return false;
      const owner = node.getAttribute("data-av-section-id") || node.closest("[data-section-id]")?.getAttribute("data-section-id") || node.closest("[data-av-section-type]")?.getAttribute("data-av-section-type") || node.closest("[data-section-type]")?.getAttribute("data-section-type") || node.closest("[id^=sec_]")?.id;
      if (owner !== selection.sectionId && owner !== selection.sectionType) return false;
      const rect = node.getBoundingClientRect(), style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
    });
    if (!target) { setPreviewAnchor(null); return; }
    target.setAttribute("data-av-selected", "true");
    const updateAnchor = () => {
      const targetRect = target.getBoundingClientRect(), rootRect = root.getBoundingClientRect();
      const left = Math.max(0, targetRect.left - rootRect.left), top = Math.max(0, targetRect.top - rootRect.top);
      const right = Math.min(root.clientWidth, targetRect.right - rootRect.left), bottom = Math.min(root.clientHeight, targetRect.bottom - rootRect.top);
      const width = Math.max(0, right - left), height = Math.max(0, bottom - top);
      if (width < 1 || height < 1) { setPreviewAnchor(null); return; }
      const labelWidth = Math.min(240, Math.max(120, root.clientWidth - 16));
      const labelLeft = Math.min(Math.max(8, left), Math.max(8, root.clientWidth - labelWidth - 8));
      const labelBelow = top < 44;
      setPreviewAnchor({ top, left: labelLeft, width, height, label: activeElementField?.label || "Selected website detail", labelBelow });
    };
    const scrollPreviewToTarget = () => {
      const rootRect = root.getBoundingClientRect(), targetRect = target.getBoundingClientRect();
      const delta = targetRect.top - rootRect.top - (root.clientHeight - targetRect.height) / 2;
      if (Math.abs(delta) > 24) root.scrollTo({ top: root.scrollTop + delta, behavior: "auto" });
      updateAnchor();
    };
    const frame = window.requestAnimationFrame(() => window.requestAnimationFrame(scrollPreviewToTarget));
    root.addEventListener("scroll", updateAnchor, { passive: true });
    window.addEventListener("resize", updateAnchor);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(updateAnchor) : null;
    observer?.observe(root); observer?.observe(target);
    const image = target.querySelector("img"); if (image) observer?.observe(image);
    return () => { window.cancelAnimationFrame(frame); root.removeEventListener("scroll", updateAnchor); window.removeEventListener("resize", updateAnchor); observer?.disconnect(); target.removeAttribute("data-av-selected"); };
  }, [panelOpen, panelMode, selection, selectedPreviewPath, activeElementField?.label, document, display.assetUrls, previewDevice]);
  useEffect(() => {
    if (!panelOpen || panelMode !== "element" || !activeElementField?.id) return;
    const frame = window.requestAnimationFrame(() => {
      const field = window.document.getElementById("easy-element-" + activeElementField.id);
      if (!(field instanceof HTMLElement)) return;
      const panelBody = field.closest(".easy-editing__panel-body");
      if (panelBody instanceof HTMLElement) {
        const fieldRect = field.getBoundingClientRect();
        const bodyRect = panelBody.getBoundingClientRect();
        const delta = fieldRect.top - bodyRect.top - (bodyRect.height - fieldRect.height) / 2;
        if (Math.abs(delta) > 8) panelBody.scrollBy({ top: delta, behavior: "auto" });
      }
      field.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [panelOpen, panelMode, selection, activeElementField?.id]);
  const selectedValue = selectedItem && selectedItemField
    ? (readEasyEditingPath(selectedItem, selectedItemField.path || selectedItemField.id) ?? selectedItemField.defaultValue ?? "")
    : selectedField && selectedSection
      ? (readEasyEditingPath(selectedSection, selectedField.path) ?? selectedField.defaultValue ?? (selectedField.control === "collection" ? [] : ""))
      : undefined;
  const selectedFieldIssues = selectedField && selectedSection ? issues.filter(issue => {
    const match = /^\$\.sections\[(\d+)\]\.(props\..+)$/.exec(issue.path || "");
    if (!match || Number(match[1]) !== document.sections.findIndex(section => section.id === selectedSection.id)) return false;
    const issuePath = match[2];
    return issuePath === selectedField.path || issuePath.startsWith(selectedField.path + "[") || issuePath.startsWith(selectedField.path + ".");
  }) : [];
  const activeStackDefinition = sectionDefinitions.find((section) =>
    section.type === stackSectionType && document.sections.some((item) => item.type === section.type)
  ) || sectionDefinitions.find((section) => document.sections.some((item) => item.type === section.type));
  const activeStackSection = activeStackDefinition && document.sections.find((section) => section.type === activeStackDefinition.type);
  const activeStackFields = activeStackDefinition ? activeStackDefinition.editor.filter(field => !(gymGuidedEnabled && activeStackDefinition.type === "products" && field.path === "props.items")) : [];

  useEffect(() => { onDirtyChange?.(isDirty); }, [isDirty, onDirtyChange]);
  // A tab-scoped recovery copy survives reloads in this tab, not closing the tab.
  // Warn whenever changes are not confirmed saved to the account, even if local recovery exists.
  useEffect(()=>{if(!setupEnabled||(!uploading&&!saving&&!isDirty))return;const warn=event=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[setupEnabled,isDirty,uploading,saving]);

  const updateBrand = value => { if (saving || operationRef.current) return; setDocument(current=>updateFlowBrand(manifest.packageId,current,value,syncBrandFooter)); };
  const updateField = (sectionType, path, value) => { if (saving) return; if(manifest.packageId===SKILL_PACKAGE&&sectionType==="enquiry_form"){if(operationRef.current)return;setDocument(current=>updateSkillForm(current,manifest,path.replace(/^props\./,""),value));return;} if(flowEnabled&&((sectionType==="header"&&path==="props.brandName")||(rentalGuidedEnabled&&sectionType==="identity"&&path==="props.businessName"))){updateBrand(value);return;} if(flowEnabled&&sectionType==="footer"&&path==="props.copyrightText")setSyncBrandFooter(false); setDocument((current) => ({
    ...current,
    sections: current.sections.map((section) => section.type === sectionType
      ? { ...section, props: writePath(section.props, path, value) }
      : section)
  })); };

  // Always derive collection edits from the latest document snapshot. Image
  // uploads can finish after the user has made other collection edits.
  const updateCollectionField = (sectionType, path, definition, itemId, fieldId, value) => { if (saving) return; setDocument((current) => {
    const section = current.sections.find((item) => item.type === sectionType);
    if (!section || !definition?.collection) return current;
    const collection = readEasyEditingPath(section, path);
    const nextCollection = updateSimpleEditorCollectionItem(collection, definition.collection, itemId, fieldId, value);
    return {
      ...current,
      sections: current.sections.map((item) => item.type === sectionType
        ? { ...item, props: writePath(item.props, path, nextCollection) }
        : item)
    };
  }); };

  const clearCanvasSelection = useCallback(() => {
    selectedNodeRef.current?.removeAttribute("data-easy-selected");
    selectedNodeRef.current = null;
  }, []);
  useEffect(() => {
    if (!selection || !panelOpen || panelMode !== "element") return;
    const node = selectedNodeRef.current;
    if (node?.isConnected) node.setAttribute("data-easy-selected", "true");
    return () => node?.removeAttribute("data-easy-selected");
  }, [selection, panelOpen, panelMode, document]);
  const enterNestedPanel = (parentMode) => {
    panelReturnModeRef.current = parentMode;
    setPanelReturnMode(parentMode);
    if (flowEnabled && panelOpen && panelHistoryRef.current) {
      panelHistoryDepthRef.current += 1;
      window.history.pushState({ ...window.history.state, bmwEditorPanel: true, bmwEditorScope: recoveryScope, bmwEditorPanelDepth: panelHistoryDepthRef.current }, "", window.location.href);
    }
  };
  const openStackEditing = (preferredType) => {
    rememberPanelOpener();
    enterNestedPanel(panelOpen ? panelMode : "sections");
    clearCanvasSelection();
    const exists = (type) => document.sections.some((section) => section.type === type);
    const nextType = exists(preferredType) ? preferredType
      : exists(stackSectionType) ? stackSectionType
      : sectionDefinitions.find((section) => exists(section.type))?.type || "";
    setPanelMode("stack");
    setStackSectionType(nextType);
    setSelection(null);
    setPanelOpen(true);
  };

  const selectStackSection = (sectionType) => {
    setStackSectionType(sectionType);
    // Keep the preview viewport stable. Stack selection changes the editor context only;
    // it must not pan or zoom the customer website while they edit its content.
  };

  const selectFromCanvas = (event) => {
    // The canvas is always an inert editing surface. Stop the event at the
    // capture boundary BEFORE it reaches template-owned React handlers, links,
    // buttons, form controls or browser navigation. This applies even when a
    // clicked control has no editable field marker.
    event.preventDefault();
    event.stopPropagation();
    if (flowEnabled && flowPreview) return;
    const eventTarget = event.target instanceof Element ? event.target : event.target?.parentElement;
    const previewRoot = previewRootRef.current;
    if (!eventTarget || !previewRoot || !previewRoot.contains(eventTarget)) return;
    const target = eventTarget.closest?.("[data-av-path]");
    if (target && !previewRoot.contains(target)) return;
    if (!target) {
      const readOnlyTarget = event.target.closest?.("[data-av-readonly]");
      if (readOnlyTarget?.getAttribute?.("data-av-readonly") === "gym-membership-plans") {
        setNotice("Membership names, prices and durations are managed in Gym Manager.");
      }
      return;
    }
    // Template renderers may expose the owning section with either the
    // editor-specific marker or the shared data-section-id contract. A
    // field can also explicitly target another section (for example, the
    // gym name repeated in the footer but stored in the header section).
    const sectionNode = target.closest?.("[data-av-section-root]")
      || target.closest?.("[data-section-id]")
      || target.closest?.('[id^="sec_"]');
    const sectionId = target.getAttribute?.("data-av-section-id")
      || sectionNode?.getAttribute?.("data-av-section-id")
      || sectionNode?.getAttribute?.("data-section-id")
      || sectionNode?.id
      || sectionNode?.getAttribute?.("data-av-section-type")
      || sectionNode?.getAttribute?.("data-section-type")
      || "";
    const next = resolveSimpleEditorPreviewSelection(
      editingContract, document, sectionId, target.getAttribute("data-av-path") || ""
    );
    if (!next) return;
    if(manifest.packageId===SKILL_PACKAGE&&next.sectionType==="enquiry_form"){openStackEditing("enquiry_form");return;}
    enterNestedPanel(panelOpen ? panelMode : "content");
    clearCanvasSelection();
    selectedNodeRef.current = target;
    setSelection(next);
    setPanelMode("element");
    setPanelOpen(true);
  };

  const upload = async (sectionType, path, event, altText = "") => { if (saving) return;
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size < 1 || file.size > MAX_IMAGE_INPUT_BYTES) { setError("Choose a photo between 1 byte and " + IMAGE_INPUT_LIMIT_MIB + " MiB. We’ll optimize it for your website."); input.value = ""; return; }
    if (typeof onUploadImage !== "function") { setError("Image upload is unavailable."); input.value = ""; return; }
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type) || file.size > MAX_IMAGE_INPUT_BYTES) {
      setError("Choose a JPG, PNG, WebP or AVIF image up to " + IMAGE_INPUT_LIMIT_MIB + " MiB."); input.value = ""; return;
    }
    if (operationRef.current) { input.value = ""; return; }
    operationRef.current = true;
    setUploading({ sectionType, path }); setError("");
    let retryFile = null;
    let retryApply = null;
    const uploadRequestId = crypto.randomUUID();
    try {
      const recommendGymPhotoStyle = gymGuidedEnabled && sectionType === "hero" && path === "props.heroImageAssetId";
      setUploadStage("Analyzing photo…");
      const transparency = recommendGymPhotoStyle ? await detectImageTransparency(file) : "unknown";
      const imageHasTransparentBackground = transparency === "transparent";
      const recommendedStyle = recommendGymPhotoStyle && transparency !== "unknown"
        ? (imageHasTransparentBackground ? "cutout" : "standard") : null;
      setUploadStage("Adjusting photo…");
      const prepared = await requestImageAdjustment(
        file,
        imageFrameRatio(manifest.packageId, document, sectionType, path),
        imageInitialMode(manifest.packageId, document, sectionType, path),
        imageInitialPositionY(manifest.packageId, document, sectionType),
        "",
        getImageOptimizationProfile(sectionType, path).maxLongEdge
      );
      if (!prepared) return;
      setUploadStage("Optimizing photo…");
      const optimized = await optimizePreparedImage(prepared, getImageOptimizationProfile(sectionType, path));
      const applyUploaded = result => { updateField(sectionType, path, result.assetId); setAssetUrls(current => ({ ...current, [result.assetId]: result.publicUrl })); rememberOriginalImageSource(result.assetId, file); };
      retryFile = optimized.file; retryApply = applyUploaded;
      setUploadStage("Uploading photo…");
      const result = await onUploadImage(optimized.file, uploadRequestId, altText);
      if (!result?.assetId || !result?.publicUrl) { setPendingImageRetry({ file: optimized.file, apply: applyUploaded, idempotencyKey: uploadRequestId, altText }); throw new Error("The image service returned an invalid asset."); }
      applyUploaded(result);
      if (recommendedStyle) updateField(sectionType, "props.imageStyle", recommendedStyle);
      setPendingImageRetry(null);
      const recommendation = recommendedStyle === "cutout"
        ? "We found a transparent background and selected Person without background."
        : recommendedStyle === "standard"
          ? "This looks like a regular photo, so we selected Regular photo."
          : recommendGymPhotoStyle ? "We couldn’t confidently identify the background. Your current photo style was kept." : "";
      setNotice([recommendation, optimized.unchanged ? "Photo uploaded. Save your website changes to keep it." : "Photo optimized and uploaded. Save your website changes to keep it."].filter(Boolean).join(" "));
    } catch (reason) { if (retryFile && retryApply) setPendingImageRetry({ file: retryFile, apply: retryApply, idempotencyKey: uploadRequestId, altText }); setError((reason.message || "Could not upload this image.")+" Your previous photo is unchanged." + (retryFile ? " Use Retry upload to send the prepared photo again." : " Choose the photo again to retry.")); }
    finally { operationRef.current = false; setUploading(null); setUploadStage(""); input.value = ""; }
  };

  const collectionUploadTarget = (sectionType,path,itemId,itemFieldId) => {
    const field=editingContract.sections.find(item=>item.type===sectionType)?.editor?.find(item=>item.path===path);
    const itemField=field?.collection?.itemFields?.find(item=>item.id===itemFieldId);
    const items=readEasyEditingPath(document.sections.find(item=>item.type===sectionType),path);
    return field?.collection&&itemField?.control==="image-asset"&&Array.isArray(items)&&items.some(item=>item?.[field.collection.idKey||"id"]===itemId)?{field,imagePath:path+".@"+itemId+"."+(itemField.path||itemField.id)}:null;
  };
  const uploadCollection = async (sectionType, path, event, itemId, itemFieldId, altText = "") => { if (saving) return;
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size < 1 || file.size > MAX_IMAGE_INPUT_BYTES) { setError("Choose a photo between 1 byte and " + IMAGE_INPUT_LIMIT_MIB + " MiB. We’ll optimize it for your website."); input.value = ""; return; }
    if (typeof onUploadImage !== "function") { setError("Image upload is unavailable."); input.value = ""; return; }
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type) || file.size > MAX_IMAGE_INPUT_BYTES) { setError("Choose a JPG, PNG, WebP or AVIF image up to " + IMAGE_INPUT_LIMIT_MIB + " MiB."); input.value = ""; return; }
    const target=collectionUploadTarget(sectionType,path,itemId,itemFieldId);
    if(!target){setError("This image field is no longer available.");input.value="";return;}
    const {imagePath}=target;
    if (operationRef.current) { input.value = ""; return; }
    operationRef.current = true;
    setUploading({ sectionType, path, itemId, itemFieldId }); setError("");
    let retryFile = null;
    let retryApply = null;
    const uploadRequestId = crypto.randomUUID();
    try {
      setUploadStage("Adjusting photo…");
      const prepared = await requestImageAdjustment(file, imageFrameRatio(manifest.packageId, document, sectionType, imagePath), imageInitialMode(manifest.packageId, document, sectionType, imagePath), imageInitialPositionY(manifest.packageId, document, sectionType), "", getImageOptimizationProfile(sectionType, imagePath).maxLongEdge);
      if (!prepared) return;
      setUploadStage("Optimizing image…");
      const optimized = await optimizePreparedImage(prepared, getImageOptimizationProfile(sectionType, imagePath));
      const applyUploaded = result => { const currentTarget = collectionUploadTarget(sectionType, path, itemId, itemFieldId); if (!currentTarget) throw new Error("This list item changed while the photo was uploading. Reopen the item before retrying."); updateCollectionField(sectionType, path, currentTarget.field, itemId, itemFieldId, result.assetId); setAssetUrls(current => ({ ...current, [result.assetId]: result.publicUrl })); rememberOriginalImageSource(result.assetId, file); };
      retryFile = optimized.file; retryApply = applyUploaded;
      setUploadStage("Uploading photo…");
      const result = await onUploadImage(optimized.file, uploadRequestId, altText);
      if (!result?.assetId || !result?.publicUrl) { setPendingImageRetry({ file: optimized.file, apply: applyUploaded, idempotencyKey: uploadRequestId, altText }); throw new Error("The image service returned an invalid asset."); }
      applyUploaded(result);
      setPendingImageRetry(null);
      setNotice(optimized.unchanged ? "Image uploaded. Save your website changes to keep it." : "Image optimized: " + Math.round(file.size / 1024) + " KB → " + Math.round(optimized.file.size / 1024) + " KB. Image uploaded. Save your website changes to keep it.");
    } catch (reason) { if (retryFile && retryApply) setPendingImageRetry({ file: retryFile, apply: retryApply, idempotencyKey: uploadRequestId, altText }); setError((reason.message || "Could not upload this image.")+" Your previous photo is unchanged." + (retryFile ? " Use Retry upload to send the prepared photo again." : " Choose the photo again to retry.")); }
    finally { operationRef.current = false; setUploading(null); setUploadStage(""); input.value = ""; }
  };

  const adjustExistingPhoto = async (sectionType, path, assetId, applyValue, itemContext = null, altText = "") => {
    if (saving || operationRef.current) return;
    const originalSourceFile = originalImageFilesRef.current.get(assetId) || null;
    const sourceUrl = effectiveAssetUrls[assetId];
    if (!sourceUrl && !originalSourceFile) {
      setError("This photo is not available to adjust right now. Your saved photo is unchanged.");
      return;
    }
    if (typeof onUploadImage !== "function") {
      setError("Photo upload is unavailable. Your saved photo is unchanged.");
      return;
    }
    operationRef.current = true;
    setUploading({ sectionType, path: itemContext?.fieldPath || path, itemId: itemContext?.itemId, itemFieldId: itemContext?.itemFieldId });
    setError("");
    let retryFile = null;
    let retryApply = null;
    const uploadRequestId = crypto.randomUUID();
    try {
      setUploadStage("Opening your current photo…");
      setUploadStage("Adjusting photo…");
      const prepared = await requestImageAdjustment(
        originalSourceFile,
        imageFrameRatio(manifest.packageId, document, sectionType, path),
        imageInitialMode(manifest.packageId, document, sectionType, path),
        imageInitialPositionY(manifest.packageId, document, sectionType),
        originalSourceFile ? "" : sourceUrl,
        getImageOptimizationProfile(sectionType, path).maxLongEdge
      );
      if (!prepared) return;
      setUploadStage("Preparing your adjusted photo…");
      const optimized = await optimizePreparedImage(prepared, getImageOptimizationProfile(sectionType, path));
      const applyUploaded = result => { applyValue(result.assetId); setAssetUrls(current => ({ ...current, [result.assetId]: result.publicUrl })); if (originalSourceFile) rememberOriginalImageSource(result.assetId, originalSourceFile); };
      retryFile = optimized.file; retryApply = applyUploaded;
      setUploadStage("Uploading adjusted photo…");
      const result = await onUploadImage(optimized.file, uploadRequestId, altText);
      if (!result?.assetId || !result?.publicUrl) { setPendingImageRetry({ file: optimized.file, apply: applyUploaded, idempotencyKey: uploadRequestId, altText }); throw new Error("The photo service returned an invalid result."); }
      applyUploaded(result);
      setPendingImageRetry(null);
      setNotice("Adjusted photo uploaded. Save your website changes to keep it.");
    } catch (reason) {
      if (retryFile && retryApply) setPendingImageRetry({ file: retryFile, apply: retryApply, idempotencyKey: uploadRequestId, altText });
      setError((reason?.message || "Could not adjust this photo.") + " Your previous photo is unchanged." + (retryFile ? " Use Retry upload to send the prepared photo again." : " You can try again."));
    } finally {
      operationRef.current = false;
      setUploading(null);
      setUploadStage("");
    }
  };

  const uploadBioPhoto = async (file,ratio,apply) => {
    if (operationRef.current || saving) return;
    if (!file || file.size < 1 || !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type) || file.size > MAX_IMAGE_INPUT_BYTES) {
      setError("Choose a JPG, PNG, WebP or AVIF image up to " + IMAGE_INPUT_LIMIT_MIB + " MiB."); return;
    }
    if (typeof onUploadImage !== "function") { setError("Image upload is unavailable."); return; }
    operationRef.current=true;setUploading({ kind: "bio-product" });setError("");
    let retryFile = null;
    let retryApply = null;
    const uploadRequestId = crypto.randomUUID();
    try { setUploadStage("Adjusting photo…");const prepared=await requestImageAdjustment(file,ratio,"fill",0.5,"",getImageOptimizationProfile("product").maxLongEdge);if(!prepared)return;setUploadStage("Optimizing image…");const optimized=await optimizePreparedImage(prepared,getImageOptimizationProfile("product"));const applyUploaded=result=>{setAssetUrls(current=>({...current,[result.assetId]:result.publicUrl}));rememberOriginalImageSource(result.assetId,file);apply(result);};retryFile=optimized.file;retryApply=applyUploaded;setUploadStage("Uploading photo…");
      const result=await onUploadImage(optimized.file, uploadRequestId);if(!result?.assetId||!result?.publicUrl){setPendingImageRetry({file:optimized.file,apply:applyUploaded,idempotencyKey:uploadRequestId});throw Error("Image upload failed.");}applyUploaded(result);setPendingImageRetry(null);setNotice(optimized.unchanged?"Image uploaded. Save your website changes to keep it.":"Image optimized and uploaded. Save your website changes to keep it."); }
    catch(reason){if(retryFile&&retryApply)setPendingImageRetry({file:retryFile,apply:retryApply,idempotencyKey:uploadRequestId});setError((reason.message||"Could not upload photo.")+" Your previous photo is unchanged."+(retryFile?" Use Retry upload to send the prepared photo again.":" Choose the photo again to retry."));}
    finally{operationRef.current=false;setUploading(null);setUploadStage("");}
  };
  const retryPreparedImageUpload = async () => {
    if (!pendingImageRetry || typeof onUploadImage !== "function" || saving || operationRef.current) return;
    operationRef.current = true;
    setUploading({ kind: "image-retry" });
    setUploadStage("Uploading prepared photo…");
    setError("");
    try {
      const result = await onUploadImage(pendingImageRetry.file, pendingImageRetry.idempotencyKey, pendingImageRetry.altText || "");
      if (!result?.assetId || !result?.publicUrl) throw new Error("The image service returned an invalid asset.");
      pendingImageRetry.apply(result);
      setPendingImageRetry(null);
      setNotice("Photo uploaded. Save your website changes to keep it in your draft.");
    } catch (reason) {
      setError((reason?.message || "The prepared photo could not be uploaded.") + " Your previous photo is unchanged. You can retry again.");
    } finally {
      operationRef.current = false;
      setUploading(null);
      setUploadStage("");
    }
  };

  const save = useCallback(async () => {
    if (saving || uploading || operationRef.current || (flowEnabled&&(!flowOnline||conflictRef.current))) return false;
    if (issues.length) {
      const issue = issues[0];
      setError(issue.path.startsWith("$manifest")
        ? "This template’s editor configuration needs an update. Your draft has not been uploaded."
        : "Review " + issue.path.replace(/^\$\.sections\[(\d+)\]/, (_, index) => humanize(document.sections[Number(index)]?.type || "section")).replace(/\.props\./, " · ").replace(/^\$\./, "") + ": " + issue.message);
      return false;
    }
    operationRef.current = true;
    setSaving(true); setError(""); setNotice("");
    const savedWindowScroll = typeof window !== "undefined" ? window.scrollY : 0;
    const savedCanvasScroll = previewCanvasRef.current?.scrollTop ?? 0;
    const savedPreviewScroll = previewRootRef.current?.scrollTop ?? 0;
    try { const receipt=await onSave(document); if(flowEnabled&&Number.isSafeInteger(receipt?.revision))revisionRef.current=receipt.revision; markSaved(document); setFlowSaveFailed(false); setNotice("Draft saved just now"); window.requestAnimationFrame(()=>{previewCanvasRef.current?.scrollTo({top:savedCanvasScroll,behavior:"auto"});previewRootRef.current?.scrollTo({top:savedPreviewScroll,behavior:"auto"});window.scrollTo({top:savedWindowScroll,behavior:"auto"});}); return true; }
    catch (reason) { if(flowEnabled){setFlowSaveFailed(true);if(isDraftRevisionConflict(reason)){conflictRef.current="current";setFlowConflict("current");setError("A newer draft exists. Your edits have not been uploaded. Review or export your recovery copy before reopening.");return false;}} setError(getEditorSaveFailureMessage(reason,isBio)); return false; }
    finally { operationRef.current = false; setSaving(false); }
  }, [saving, uploading, flowEnabled, flowOnline, issues, isBio, document, onSave, markSaved]);
  const publish = async () => {
    if (pendingImageRetry) { setError("Retry or discard the prepared photo before publishing."); return; }
    if (saving || uploading || issues.length || operationRef.current || (flowEnabled&&(!flowOnline||conflictRef.current))) return;
    operationRef.current = true;
    setSaving(true); setError(""); setNotice("");
    try { const saved = await onSave(document); if(flowEnabled&&Number.isSafeInteger(saved?.revision))revisionRef.current=saved.revision; markSaved(document); setFlowSaveFailed(false); await onPublish(saved); setFlowPublishReview(false); setNotice("Website published successfully"); }
    catch (reason) { if(flowEnabled&&isDraftRevisionConflict(reason)){conflictRef.current="current";setFlowConflict("current");setFlowSaveFailed(true);} setError(reason.message || "Could not publish this website."); }
    finally { operationRef.current = false; setSaving(false); }
  };

  const exitEditor = () => {
    if (saving || uploading || operationRef.current) return;
    if (pendingImageRetry) { setError("Retry or discard the prepared photo before leaving the editor."); return; }
    if (isDirty) { exitDialogTriggerRef.current = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null; setExitDialogOpen(true); return; }
    onExit?.();
  };
  const saveAndExit = async () => {
    if (saving || uploading || operationRef.current) return;
    const saved = await save();
    if (saved) { setExitDialogOpen(false); onExit?.(); }
  };
  const discardAndExit = () => {
    if (saving || uploading || operationRef.current) return;
    if (recoveryScope && (!clearBioRecovery(bioTabStorage(), recoveryScope) || !clearFlowContext(bioTabStorage(), recoveryScope))) {
      setError("The local recovery copy could not be cleared. Keep this editor open and try again.");
      return;
    }
    setExitDialogOpen(false);
    onExit?.();
  };

  const latestSave=useRef(save);
  useEffect(()=>{latestSave.current=save;},[save]);
  const pendingAutoSaveRef=useRef(false);
  useEffect(()=>{
    if(!canAutoSave({enabled:flowEnabled,scope:Number.isSafeInteger(recoveryRevision)&&recoveryRevision>=1?recoveryScope:"",dirty:isDirty,online:flowOnline,busy:saving||Boolean(uploading),invalid:issues.length>0,blocked:Boolean(flowConflict)||flowSaveFailed,panelOpen,customizing:bioCustomizing,preview:flowPreview||flowPublishReview||exitDialogOpen}))return;
    if(pendingAutoSaveRef.current&&!saving&&!uploading){
      pendingAutoSaveRef.current=false;
      void latestSave.current();
      return;
    }
    const timeout=window.setTimeout(()=>{
      if(navigator.onLine===false||conflictRef.current)return;
      if(operationRef.current){pendingAutoSaveRef.current=true;return;}
      void latestSave.current();
    },4000);
    return()=>window.clearTimeout(timeout);
  },[flowEnabled,recoveryScope,recoveryRevision,document,isDirty,flowOnline,saving,uploading,issues.length,flowConflict,flowSaveFailed,panelOpen,bioCustomizing,flowPreview,flowPublishReview,guidedOpen,exitDialogOpen]);
  useEffect(()=>{
    if(!flowEnabled||!recoveryScope||resumeContext||flowConflict||flowPreview||flowPublishReview||guidedOpen)return;
    const record=()=>writeFlowContext(bioTabStorage(),recoveryScope,{device:previewDevice,section:panelOpen?(selection?.sectionType||stackSectionType):"",panel:bioNav.panel,scroll:bioCustomizing?0:window.scrollY},document);
    record();
    let timer;const scroll=()=>{window.clearTimeout(timer);timer=window.setTimeout(record,200);};
    if(!bioCustomizing)window.addEventListener("scroll",scroll,{passive:true});
    return()=>{window.clearTimeout(timer);window.removeEventListener("scroll",scroll);};
  },[flowEnabled,recoveryScope,resumeContext,flowConflict,flowPreview,flowPublishReview,guidedOpen,previewDevice,panelOpen,selection,stackSectionType,bioNav.panel,bioCustomizing,document]);
  const restoreFlowContext=()=>{
    if(!resumeContext||saving||uploading)return;
    const c=resumeContext;setResumeContext(null);setPreviewDevice(c.device);
    if(c.panel){if(!bioNav.panel){bioNav.navigate("hub");if(c.panel!=="hub")bioNav.navigate(c.panel);}return;}
    if(c.section)openStackEditing(c.section);
    restoreEditorViewport(window,c.scroll);
  };
  const exportFlowRecovery=()=>{
    const copy=flowConflict==="stored"?readConflictCopy(bioTabStorage(),recoveryScope,d=>Boolean(d&&typeof d==="object"&&!Array.isArray(d))):document;
    if(!copy){setError("Recovery copy could not be read.");return;}
    const url=URL.createObjectURL(new Blob([JSON.stringify(copy,null,2)],{type:"application/json"}));const link=window.document.createElement("a");link.href=url;link.download="bringmyweb-draft-recovery.json";link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const resolveStoredConflict=()=>{if(flowConflict==="stored"){recoveryDialogTriggerRef.current=window.document.activeElement instanceof HTMLElement?window.document.activeElement:null;setStoredConflictDialogOpen(true);}};
  const confirmStoredConflict=()=>{
    if(flowConflict!=="stored")return;
    if(!clearBioRecovery(bioTabStorage(),recoveryScope)){setError("Could not clear the older recovery copy. Keep this tab open.");return;}
    conflictRef.current="";setFlowConflict("");setRecoveryWarning("");setError("");setStoredConflictDialogOpen(false);
  };
  const returnFromStack = () => {
    if (saving || uploading || operationRef.current) return;
    if (flowEnabled && panelHistoryDepthRef.current > 1) {
      window.history.back();
      return;
    }
    clearCanvasSelection();
    setSelection(null);
    setStackSectionType("");
    setPanelMode(panelReturnModeRef.current === "settings" ? "settings" : panelReturnModeRef.current || "sections");
    setPanelOpen(true);
  };
  const closePanel = useCallback((restoreFocus = false) => {
    if (panelHistoryRef.current) {
      const depth = Math.max(1, panelHistoryDepthRef.current);
      panelHistoryRef.current = false;
      panelHistoryDepthRef.current = 0;
      window.history.go(-depth);
    }
    clearCanvasSelection();
    setPanelCloseDialogOpen(false);
    setPanelOpen(false);
    setSelection(null);
    setPanelOffset({x:0,y:0});
    if (restoreFocus) restorePanelFocus();
  }, [clearCanvasSelection, restorePanelFocus]);
  const requestPanelClose = useCallback(() => {
    if (flowBusy) return;
    if (isDirty) {
      panelCloseTriggerRef.current = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : panelElementRef.current?.querySelector(".easy-editing__panel-close") || null;
      setPanelCloseDialogOpen(true);
      return;
    }
    closePanel(true);
  }, [flowBusy, isDirty, closePanel, setPanelCloseDialogOpen]);
  useEffect(() => {
    if (!flowEnabled) return;
    if (panelOpen && !panelHistoryRef.current) {
      panelHistoryDepthRef.current = 1;
      window.history.pushState({ ...window.history.state, bmwEditorPanel: true, bmwEditorScope: recoveryScope, bmwEditorPanelDepth: 1 }, "", window.location.href);
      panelHistoryRef.current = true;
    }
    if (!panelOpen) {
      panelHistoryRef.current = false;
      panelHistoryDepthRef.current = 0;
    }
  }, [flowEnabled, panelOpen, recoveryScope]);
  const undoWithFeedback = useCallback(() => {
    if (!canUndo || saving || uploading) return;
    undo();
    setNotice("Last change undone. Save your draft to keep this version.");
  }, [canUndo, saving, uploading, undo]);
  const redoWithFeedback = useCallback(() => {
    if (!canRedo || saving || uploading) return;
    redo();
    setNotice("Change restored. Save your draft to keep this version.");
  }, [canRedo, saving, uploading, redo]);
  useEffect(() => {
    if (!flowEnabled) return;
    const onPopState = () => {
      if (!panelHistoryRef.current) return;
      if (panelCloseDialogOpen) {
        window.history.pushState({ ...window.history.state, bmwEditorPanel: true, bmwEditorScope: recoveryScope, bmwEditorPanelDepth: panelHistoryDepthRef.current }, "", window.location.href);
        panelHistoryRef.current = true;
        setPanelCloseDialogOpen(false);
        return;
      }
      if (saving || uploading || operationRef.current) {
        // The browser already popped the panel entry. Restore it so an active
        // upload/save cannot be abandoned by hardware or browser Back.
        window.history.pushState({ ...window.history.state, bmwEditorPanel: true, bmwEditorScope: recoveryScope, bmwEditorPanelDepth: panelHistoryDepthRef.current }, "", window.location.href);
        panelHistoryRef.current = true;
        return;
      }
      if (panelHistoryDepthRef.current === 1 && isDirty) {
        panelCloseTriggerRef.current = panelElementRef.current?.querySelector(".easy-editing__panel-close") || null;
        window.history.pushState({ ...window.history.state, bmwEditorPanel: true, bmwEditorScope: recoveryScope, bmwEditorPanelDepth: 1 }, "", window.location.href);
        panelHistoryRef.current = true;
        setPanelCloseDialogOpen(true);
        return;
      }
      if (panelHistoryDepthRef.current > 1) {
        panelHistoryDepthRef.current -= 1;
        clearCanvasSelection();
        setSelection(null);
        setStackSectionType("");
        setPanelMode(panelReturnModeRef.current || "sections");
        return;
      }
      panelHistoryRef.current = false;
      panelHistoryDepthRef.current = 0;
      clearCanvasSelection();
      setPanelOpen(false);
      setSelection(null);
      setPanelOffset({x:0,y:0});
      restorePanelFocus();
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape" && panelCloseDialogOpen) {
        event.preventDefault();
        setPanelCloseDialogOpen(false);
        return;
      }
      if (event.key === "Escape" && panelOpen && !saving && !uploading && !operationRef.current) {
        event.preventDefault();
        requestPanelClose();
        return;
      }
      const target = event.target;
      const isTyping = target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (flowEnabled && !panelCloseDialogOpen && !exitDialogOpen && !storedConflictDialogOpen && !gymServicesReviewOpen && !isTyping && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redoWithFeedback(); else undoWithFeedback();
      }
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [flowEnabled, panelOpen, panelCloseDialogOpen, exitDialogOpen, storedConflictDialogOpen, gymServicesReviewOpen, saving, uploading, isDirty, recoveryScope, closePanel, requestPanelClose, clearCanvasSelection, restorePanelFocus, redoWithFeedback, undoWithFeedback]);
  const elementTitle = activeElementField?.label || (activeElementField?.control === "image-asset" ? "Change photo" : activeElementField?.control === "color" ? "Change colour" : activeElementField?.control === "link" ? "Edit link" : ["text","textarea"].includes(activeElementField?.control || "text") ? "Edit text" : "Edit selected item");
  useEffect(() => {
    if (!panelOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const panel = panelElementRef.current;
      if (panel && !panel.contains(window.document.activeElement)) panel.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [panelOpen, panelMode, selection]);
  useEffect(() => {
    if (!panelOpen) return;
    const clampPanel = () => {
      const panel = panelElementRef.current;
      if (!panel) return;
      if (window.matchMedia("(max-width:760px)").matches) { setPanelOffset({ x: 0, y: 0 }); return; }
      const rect = panel.getBoundingClientRect();
      const dx = rect.left < 8 ? 8 - rect.left : rect.right > window.innerWidth - 8 ? window.innerWidth - 8 - rect.right : 0;
      const dy = rect.top < 8 ? 8 - rect.top : rect.bottom > window.innerHeight - 8 ? window.innerHeight - 8 - rect.bottom : 0;
      if (dx || dy) setPanelOffset(current => ({ x: current.x + dx, y: current.y + dy }));
    };
    const frame = window.requestAnimationFrame(clampPanel);
    window.addEventListener("resize", clampPanel);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("resize", clampPanel); };
  }, [panelOpen]);
  const keepDialogFocus = event => {
    if (event.key !== "Tab") return;
    const dialog = event.currentTarget;
    const focusable = Array.from(dialog.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(node => !node.hasAttribute("hidden") && node.getAttribute("aria-hidden") !== "true");
    if (!focusable.length) { event.preventDefault(); dialog.focus(); return; }
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (window.document.activeElement === dialog) { event.preventDefault(); (event.shiftKey ? last : first).focus(); return; }
    if (event.shiftKey && window.document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && window.document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  const startPanelDrag = (event) => {
    if (window.matchMedia("(max-width:760px)").matches || event.button !== 0 || event.target.closest("button,input,textarea,select,label")) return;
    const panel = event.currentTarget.closest(".easy-editing__panel");
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startOffset: panelOffset, rect };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };
  const movePanelDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const width = drag.rect.width;
    const height = drag.rect.height;
    const nextX = drag.startOffset.x + event.clientX - drag.startX;
    const nextY = drag.startOffset.y + event.clientY - drag.startY;
    const minX = drag.startOffset.x + 8 - drag.rect.left;
    const maxX = drag.startOffset.x + window.innerWidth - width - 8 - drag.rect.left;
    const minY = drag.startOffset.y + 8 - drag.rect.top;
    const maxY = drag.startOffset.y + window.innerHeight - height - 8 - drag.rect.top;
    setPanelOffset({ x: Math.min(maxX, Math.max(minX, nextX)), y: Math.min(maxY, Math.max(minY, nextY)) });
  };
  const stopPanelDrag = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const renderBrandSync = () => flowEnabled && <div className="flow-content-sync"><label><input type="checkbox" checked={syncBrandFooter&&footerCanSync} disabled={saving||Boolean(uploading)||!footerCanSync} onChange={event=>setSyncBrandFooter(event.target.checked)}/> Update matching footer text with my name</label><small>{footerCanSync?"Optional for this editing session. Turn off to keep the footer independent.":"Custom or unavailable footer text stays independent. Edit it separately."}</small></div>;
  const renderField = (definition, field, prefix = "stack") => {
    if (gymGuidedEnabled && definition.type === "products" && field.path === "props.items") return null;
    const fieldValue = readEasyEditingPath(document.sections.find(item => item.type === definition.type), field.path) ?? field.defaultValue ?? (field.control === "collection" || field.control === "multi-select" ? [] : "");
    return <div className="easy-editing__field" key={prefix + "-" + definition.type + "-" + field.id}>
      <label htmlFor={"easy-" + prefix + "-" + definition.type + "-" + field.id}>{field.label || humanize(field.id)}</label>
      <EasyField
        field={gymGuidedEnabled && definition.type === "hero" && field.path === "props.serviceChipIds"
          ? { ...field, options: (document.sections.find((item) => item.type === "services")?.props?.items || []).map((item) => ({ value: item.id, label: item.title || "Service" })) }
          : field}
        value={fieldValue}
        id={"easy-" + prefix + "-" + definition.type + "-" + field.id}
        locationLabel={definition.type === "hero" ? "Home page" : humanize(definition.type)}
        assetUrls={effectiveAssetUrls}
        uploading={isUploadingField(uploading, definition.type, field.path)}
        uploadingIdentity={uploading?.sectionType === definition.type && uploading?.path === field.path ? uploading : null}
        uploadStage={uploadStage}
         uploadDisabled={Boolean(uploading) || Boolean(pendingImageRetry)}
        editingDisabled={saving}
        onChange={(value) => updateField(definition.type, field.path, value)}
        onUpload={(event,altText) => upload(definition.type, field.path, event, altText)}
        onUploadCollection={(event, itemId, itemFieldId, altText) => uploadCollection(definition.type, field.path, event, itemId, itemFieldId, altText)}
        onAdjust={(altText) => adjustExistingPhoto(definition.type, field.path, fieldValue, assetId => updateField(definition.type, field.path, assetId), null, altText)}
        onAdjustCollection={(itemId, itemFieldId, assetId, altText) => {
          const target = collectionUploadTarget(definition.type, field.path, itemId, itemFieldId);
          if (!target) return;
          adjustExistingPhoto(definition.type, target.imagePath, assetId, nextAssetId => updateCollectionField(definition.type, field.path, target.field, itemId, itemFieldId, nextAssetId), { itemId, fieldPath: field.path, itemFieldId }, altText);
        }}
      />
      {flowEnabled && manifest.packageId === "tpl_biostudio_v1" && definition.type === "contact_info" && field.path === "props.whatsapp" && <small className="easy-editing__note">Product and contact WhatsApp buttons use this number automatically.</small>}
      {gymGuidedEnabled && definition.type === "hero" && field.path === "props.heroImageAssetId" && <fieldset className="easy-editing__photo-style"><legend>How should your photo appear?</legend><p>Choose the presentation that suits your image. We select a style from your uploaded photo; you can change it here at any time.</p><div role="group" aria-label="Gym hero photo style"><button type="button" className="easy-editing__secondary" aria-pressed={(document.sections.find(item => item.type === "hero")?.props?.imageStyle || "cutout") === "cutout"} disabled={saving || Boolean(uploading)} onClick={() => updateField("hero", "props.imageStyle", "cutout")}>Person without background</button><button type="button" className="easy-editing__secondary" aria-pressed={document.sections.find(item => item.type === "hero")?.props?.imageStyle === "standard"} disabled={saving || Boolean(uploading)} onClick={() => updateField("hero", "props.imageStyle", "standard")}>Regular photograph</button></div><small>Use the first option for transparent athlete images and the second for gym interiors, equipment and group photos.</small></fieldset>}
      {definition.type==="header"&&field.path==="props.brandName"&&renderBrandSync()}
    </div>;
  };

  const openFlowDesign = () => { if (flowBusy) return; setFlowPreview(false); if(templateDesignEnabled){designPaletteBeforeOpenRef.current=document;rememberPanelOpener();enterNestedPanel(panelMode);clearCanvasSelection();setSelection(null);setPanelMode("design");setPanelOpen(true);return;} closePanel(); bioNav.navigate("hub"); };
  const cancelDesignChanges=()=>{const previous=designPaletteBeforeOpenRef.current;if(previous)setDocument(previous);designPaletteBeforeOpenRef.current=null;closePanel(true);};
  const openFlowContent = () => { if (flowBusy) return; rememberPanelOpener(); if(!quickContent.length){setFlowPreview(false); openStackEditing();return;} enterNestedPanel(panelMode); setFlowPreview(false); clearCanvasSelection(); setSelection(null); setPanelMode("content"); setPanelOpen(true); };
  const openQuickContent = entry => { if (flowBusy) return; const next=resolveSimpleEditorPreviewSelection(editingContract,document,entry.sectionId,entry.path); if(!next)return; rememberPanelOpener(); enterNestedPanel(panelOpen ? panelMode : "content"); clearCanvasSelection();setSelection(next);setPanelMode("element");setPanelOpen(true); };
  const openFlowItems = () => { if (flowBusy) return; if(gymGuidedEnabled){openStackEditing("products");return;} setFlowPreview(false); closePanel(); bioNav.navigate("products"); };
  const navigateToGymManager = async () => {
    if (flowBusy || !gymManagerHref) return false;
    if (pendingImageRetry) {
      setError("Retry or discard the prepared photo before opening Gym Manager.");
      return false;
    }
    const saved = isDirty ? await save() : true;
    if (saved) window.location.assign(gymManagerHref);
    return Boolean(saved);
  };
  const flowItemType=manifest.packageId===SKILL_PACKAGE?"services":"products";
  const flowHasItems=flowEnabled&&!gymGuidedEnabled&&document.sections.some(section=>section.type===flowItemType);
  const smartStartSteps=setupEnabled?getSmartStartSteps(manifest.packageId,document,editingContract.sections,{membershipPlans,savedDocument,assetUrls:effectiveAssetUrls,saveFailed:flowSaveFailed}):[];
  const completed=smartStartSteps.filter(step=>step.status==="saved").length;
  const setupComplete=smartStartSteps.length>0&&smartStartSteps.every(step=>step.status==="saved");
  const next=smartStartSteps.find(step=>step.status!=="saved");
  const nextLabel=next?.label;
  const previousCompletedRef = useRef(completed);
  useEffect(() => {
    const previous = previousCompletedRef.current;
    if (completed > previous && !isDirty && !saving) {
      setNotice(nextLabel
        ? "Saved. Next up: " + nextLabel + ". You can continue from the setup guide."
        : "Your essential website details are saved. Preview your website next.");
    }
    previousCompletedRef.current = completed;
  }, [completed, isDirty, saving, nextLabel]);
  const openSmartStartStep=async type=>{
    if(gymGuidedEnabled&&type==="products"){await navigateToGymManager();return;}
    const targets={
      brand:["header","props.brandName"],
      story:["hero","props.subheadline"],
      "image":["hero","props.heroImageAssetId"],
      contact:["contact_info",isBio?"props.whatsapp":"props.phone"]
    };
    const target=targets[type];
    const section=target&&document.sections.find(item=>item.type===target[0]);
    if (type === "image" && section?.enabled === false) {
      openStackEditing("hero");
      setNotice("Your Home page is hidden. Turn it back on before adding the main website photo.");
      return;
    }
    if (type === "image" && !section) {
      rememberPanelOpener();
      enterNestedPanel(panelOpen ? panelMode : "content");
      clearCanvasSelection();
      setSelection(null);
      setPanelMode("sections");
      setPanelOpen(true);
      setNotice("The Home page is missing. Review your website parts before adding its main photo.");
      return;
    }
    const fieldPath=type==="contact-details"&&!section?.props?.phone?"props.email":target?.[1];
    const selection=section&&fieldPath?resolveSimpleEditorPreviewSelection(editingContract,document,section.id,fieldPath):null;
    if(selection){rememberPanelOpener();enterNestedPanel(panelOpen?panelMode:"sections");clearCanvasSelection();setSelection(selection);setPanelMode("element");setPanelOpen(true);return;}
    openStackEditing(target?.[0] || type);
  };
  const openValidationIssue = issue => {
    const match = /^\$\.sections\[(\d+)\]\.(props\..+)$/.exec(issue?.path || "");
    const section = match ? document.sections[Number(match[1])] : null;
    const exact = section && match ? resolveSimpleEditorPreviewSelection(editingContract, document, section.id, match[2]) : null;
    setFlowPreview(false);
    if (exact) {
      rememberPanelOpener();
      enterNestedPanel(panelOpen ? panelMode : "sections");
      clearCanvasSelection();
      setSelection(exact);
      setPanelMode("element");
      setPanelOpen(true);
    } else if (section) {
      openStackEditing(section.type);
    } else {
      rememberPanelOpener();
      enterNestedPanel(panelOpen ? panelMode : "content");
      clearCanvasSelection();
      setSelection(null);
      setPanelMode("sections");
      setPanelOpen(true);
    }
  };
  const validationIssueLabel = issue => {
    const match = /^\$\.sections\[(\d+)\]\.(props\..+)$/.exec(issue?.path || "");
    if (!match) return "Website details";
    const section = document.sections[Number(match[1])];
    const definition = sectionDefinitions.find(item => item.type === section?.type);
    const field = definition?.editor?.find(item => match[2] === item.path || match[2].startsWith(item.path + "[") || match[2].startsWith(item.path + "."));
    return field?.label || (definition ? labelForSection(definition) : "Website details");
  };
  const confirmGymServices=()=>{const services=document.sections.find(section=>section.type==="services")?.props?.items||[];const ids=services.filter(item=>typeof item?.id==="string"&&typeof item?.title==="string"&&item.title.trim().length>=2).map(item=>item.id);if(!ids.length){openStackEditing("services");return;}gymServicesTriggerRef.current=window.document.activeElement instanceof HTMLElement?window.document.activeElement:null;setGymServicesReviewOpen(true);};
  const applyGymServicesConfirmation=()=>{const services=document.sections.find(section=>section.type==="services")?.props?.items||[];const ids=services.filter(item=>typeof item?.id==="string"&&typeof item?.title==="string"&&item.title.trim().length>=2).map(item=>item.id);if(!ids.length){setGymServicesReviewOpen(false);openStackEditing("services");return;}setDocument(current=>({...current,metadata:{...current.metadata,creativeStudioSetup:{...current.metadata?.creativeStudioSetup,confirmedServiceIds:ids}}}));setNotice("Service names confirmed in this draft. Save your changes to complete this step.");setGymServicesReviewOpen(false);};
  const flowHasForm=manifest.packageId===SKILL_PACKAGE&&document.sections.some(section=>section.type==="enquiry_form");
  const openFlowSections = () => { if (flowBusy) return; rememberPanelOpener(); enterNestedPanel(panelMode); setFlowPreview(false); clearCanvasSelection(); setSelection(null); setPanelMode("sections"); setPanelOpen(true); };
  const openFlowSettings = () => { if (flowBusy) return; rememberPanelOpener(); enterNestedPanel(panelMode); setFlowPreview(false); clearCanvasSelection(); setSelection(null); setPanelMode("settings"); setPanelOpen(true); };
  const customerScrollRef=useRef(0);
  const toggleFlowPreview = () => { if (flowBusy) return; if(!flowPreview){customerScrollRef.current=window.scrollY;setFlowPreview(true);}else{setFlowPreview(false);restoreEditorViewport(window,customerScrollRef.current);} };
  if(flowEnabled&&flowConflict==="stored")return <main className="easy-editing" data-flow-edition="true"><section className="flow-conflict-panel" role="region" aria-label="Draft conflict"><h1>{recoveryStatus==="invalid"?"A recovery copy needs review.":"A newer saved version exists."}</h1><p>{recoveryStatus==="invalid"?"Your tab recovery copy could not be safely loaded. It has not been replaced. Download it before continuing if you want to keep those edits.":"Your older tab recovery copy has not been applied. Download it before continuing if you want to keep those edits."}</p><button type="button" onClick={exportFlowRecovery}>Download older draft copy</button><button type="button" onClick={resolveStoredConflict}>Continue with newer saved version</button><button type="button" onClick={exitEditor}>Exit editor</button>{error&&<p role="alert">{error}</p>}</section></main>;
  if(setupEnabled&&guidedOpen&&!flowConflict&&!bioCustomizing&&!flowPreview&&!flowPublishReview)return <GuidedStudio progressKey={recoveryScope} manifest={manifest} document={document} display={display} Renderer={Renderer} device={previewDevice} onDevice={setPreviewDevice} busy={flowBusy} status={flowSaveStatus({online:flowOnline,dirty:isDirty,protectedDraft:Boolean(recoveryScope)&&!recoveryWarning,busy:saving,conflict:flowConflict,failed:flowSaveFailed})} error={error} validationIssues={issues} onFixValidation={()=>{if(operationRef.current)return;const match=/^\$?\.?sections\[(\d+)\]\.(props\..+)$/.exec(issues[0]?.path||"");const section=match?document.sections[Number(match[1])]:undefined;const exact=section&&match?resolveSimpleEditorPreviewSelection(editingContract,document,section.id,match[2]):null;setGuidedOpen(false);setSmartStartVisibility(false);if(exact){rememberPanelOpener();enterNestedPanel(panelOpen?panelMode:"sections");clearCanvasSelection();setSelection(exact);setPanelMode("element");setPanelOpen(true);}else openStackEditing(section?.type);}} onAnswer={(id,value)=>{if(!operationRef.current)setDocument(current=>applyGuidedAnswer(manifest.packageId,current,manifest,id,value));}} onPalette={id=>{if(!operationRef.current)setDocument(current=>applyGuidedPalette(manifest.packageId,current,id));}} onResetPalette={()=>{if(!operationRef.current)setDocument(current=>resetGuidedPalette(manifest.packageId,current));}} onDone={async()=>{if(operationRef.current)return;await finishGuidedSetup({dirty:isDirty,invalid:issues.length>0,save,openEditor:()=>{setGuidedOpen(false);setSmartStartVisibility(false);}});}}/>;
  if(flowEnabled&&flowPublishReview)return <FlowPublishReview siteId={siteId} templateName={templateName} brand={document.sections.find(s=>s.type==="header")?.props?.brandName||document.sections.find(s=>s.type==="identity")?.props?.businessName} Renderer={Renderer} document={document} assetUrls={effectiveAssetUrls} review={publishReview({packageId:manifest.packageId,document,savedDocument,definitions:sectionDefinitions,assetUrls:effectiveAssetUrls,membershipPlans,saveFailed:flowSaveFailed,issues,online:flowOnline,conflict:Boolean(flowConflict),busy:flowBusy})} changes={sessionChangeSummary(initialDocument,document)} busy={flowBusy} error={error} onClose={()=>{if(operationRef.current)return;setFlowPublishReview(false);const previous=publishReturnStateRef.current;publishReturnStateRef.current=null;if(previous){setPanelMode(previous.panelMode);setSelection(previous.selection);setStackSectionType(previous.stackSectionType);setPanelOpen(true);}}} onFix={async type=>{if(operationRef.current)return;if(gymGuidedEnabled&&type==="products"){if(!gymManagerHref){setError("Gym Manager is unavailable for this website. Your draft remains open.");return;}await navigateToGymManager();return;}setFlowPublishReview(false);openStackEditing(type);}} onBilling={async()=>{if(operationRef.current)return;const saved=await save();if(!saved)return;window.location.assign("/dashboard/billing?site="+encodeURIComponent(siteId)+"&returnTo="+encodeURIComponent("/dashboard/sites/"+siteId+"/edit"));}} onContinue={async()=>{if(operationRef.current)return;const saved=await save();if(!saved)return;setFlowPublishReview(false);window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>window.document.getElementById("bmw-publication-controls")?.scrollIntoView({behavior:"smooth",block:"start"})));}}/>;
  if(flowEnabled&&flowPreview&&Renderer)return <FlowCustomerView document={document} assetUrls={effectiveAssetUrls} Renderer={Renderer} packageId={manifest.packageId} initialDevice={previewDevice} onDeviceChange={setPreviewDevice} onClose={toggleFlowPreview}/>;
  return <main className="easy-editing" data-flow-edition={flowEnabled ? "true" : undefined} data-flow-preview={flowEnabled && flowPreview ? "true" : undefined} data-easy-editing-root data-creative-device={previewDevice} data-creative-tour={tourStep||undefined}>
    <header className="easy-editing__bar">
      <button type="button" className="easy-editing__back" onClick={exitEditor} disabled={saving || Boolean(uploading) || Boolean(pendingImageRetry)}>← {exitLabel}</button>
      <div className="easy-editing__identity"><strong>{document.sections.find(section=>section.type==="header")?.props?.brandName||document.sections.find(section=>section.type==="identity")?.props?.businessName||templateName}</strong><small>{flowEnabled ? "Creative Studio" : "Easy Editing"}</small></div>
      {headerExtras ? <div className="easy-editing__header-extras">{headerExtras}</div> : null}
      <div className="easy-editing__status" data-state={editorStatusState({uploading,saving,conflict:flowEnabled&&flowConflict,error,offline:flowEnabled&&!flowOnline,dirty:isDirty})} role="status" aria-live="polite">{uploading ? (uploadStage || "Preparing photo…") : saving ? "Saving website changes…"  : error&&!isDirty&&!flowConflict ? "Review the editor message" : flowEnabled&&!flowOnline&&!isDirty&&!flowConflict ? "Offline · No unsaved changes" : flowEnabled?(!isDirty&&notice?notice:flowSaveStatus({online:flowOnline,dirty:isDirty,protectedDraft:Boolean(recoveryScope)&&!recoveryWarning,busy:saving,conflict:flowConflict,failed:flowSaveFailed})):isDirty ? (isBio&&recoveryScope&&!recoveryWarning?"Draft protected on this tab · Save to account":"Unsaved changes") : notice || "All changes saved"}{uploadStage.toLowerCase().includes("optimizing") && <button type="button" className="easy-editing__text-button" onClick={() => imageProcessingControllerRef.current?.abort()}>Cancel processing</button>}</div>
      <div className="easy-editing__actions">
        <button type="button" className="easy-editing__history-button" aria-label="Undo last change" title="Undo" onClick={undoWithFeedback} disabled={!canUndo || saving || Boolean(uploading)}><Undo2 size={16} aria-hidden="true"/></button><button type="button" className="easy-editing__history-button" aria-label="Redo last change" title="Redo" onClick={redoWithFeedback} disabled={!canRedo || saving || Boolean(uploading)}><Redo2 size={16} aria-hidden="true"/></button><details className="easy-editing__history-menu"><summary aria-label="More editing actions"><span aria-hidden="true">⋯</span> More options</summary><div><button type="button" data-editor-action="history" aria-label="Undo last change" onClick={undoWithFeedback} disabled={!canUndo || saving || Boolean(uploading)}>Undo</button><button type="button" data-editor-action="history" aria-label="Redo last change" onClick={redoWithFeedback} disabled={!canRedo || saving || Boolean(uploading)}>Redo</button>{canReopenGuidedStudio({flowEnabled:setupEnabled,bioCustomizing,flowPreview,introOpen,tourStep,flowConflict})&&<button type="button" className="guided-reopen" disabled={flowBusy} onClick={()=>{if(operationRef.current)return;setFlowPreview(false);closePanel();setSmartStartVisibility(true);setGuidedOpen(true);}}>Website setup</button>}</div></details>
        {setupEnabled&&!setupComplete&&<button type="button" className="ss-editor-content-action" disabled={flowBusy} onClick={()=>{setSmartStartVisibility(true);window.requestAnimationFrame(()=>window.document.querySelector(".flow-smart-start")?.scrollIntoView({behavior:"smooth",block:"start"}));}}>Finish website setup</button>}
        {!flowEnabled&&<button type="button" className="ss-editor-content-action" disabled={saving||Boolean(uploading)} onClick={() => openStackEditing()}><PenLine size={15} aria-hidden="true"/>Edit content</button>}
{!flowEnabled && <div className="ss-preview-device-switch" role="group" aria-label="Preview device">
          {["desktop", "tablet", "mobile"].map((device) => {
            const DeviceIcon = device === "desktop" ? Monitor : device === "tablet" ? Tablet : Smartphone;
            const label = device === "desktop" ? "Desktop preview" : device === "tablet" ? "Tablet preview" : "Mobile preview";
            return <button key={device} type="button" aria-label={label} title={label} aria-pressed={previewDevice === device} onClick={() => setPreviewDevice(device)}><DeviceIcon size={16} aria-hidden="true"/><span>{device[0].toUpperCase()+device.slice(1)}</span></button>;
          })}
        </div>}
        {!flowEnabled&&<button type="button" className="ss-editor-layout-action" data-creative-tour-target="layout" onClick={() => { if(isBio){closePanel();bioNav.navigate("hub");}else setStackModeOpen(true); }} disabled={saving || Boolean(uploading)}><LayoutTemplate size={16} aria-hidden="true"/>Change layout</button>}
        {flowEnabled&&<button type="button" aria-pressed={flowPreview} aria-label={flowPreview?"Return to editing":"Preview website · Current draft"} disabled={flowBusy} onClick={toggleFlowPreview}>{flowPreview?<EyeOff size={16} aria-hidden="true"/>:<Eye size={16} aria-hidden="true"/>}{flowPreview?"Continue editing":<>Preview website <span className="easy-editing__draft-indicator">Draft</span></>}</button>}
        
        <div className="easy-editing__primary-actions">
          <button type="button" className="easy-editing__save" data-dirty={isDirty} data-creative-tour-target="save" onClick={save} disabled={saving || Boolean(uploading) || issues.length > 0 || (flowEnabled&&(!flowOnline||Boolean(flowConflict)))}><Save size={16} aria-hidden="true"/>{flowEnabled?(flowSaveFailed?"Retry save":isDirty?"Save changes":"Saved"):"Save draft"}</button>
          <button type="button" className="is-primary" onClick={flowEnabled?()=>{if(operationRef.current)return;publishReturnStateRef.current=panelOpen?{panelMode,selection,stackSectionType}:null;setError("");closePanel();setFlowPublishReview(true);}:publish} disabled={saving || Boolean(uploading) || Boolean(pendingImageRetry) || (!flowEnabled&&issues.length > 0)}><Globe size={16} aria-hidden="true"/>{saving?"Saving…":uploading?"Uploading photo…":flowEnabled?"Review & publish":"Publish website"}</button>
        </div>
      </div>
      {issues.length>0&&<p className="easy-editing__action-hint" role="status">{issues.length} website {issues.length===1?"issue needs":"issues need"} attention. <button type="button" onClick={()=>openValidationIssue(issues[0])}>View issues</button></p>}
    </header>
    {statusPanel ? <div className="easy-editing__status-panel">{setupEnabled&&next ? <details className="flow-publishing-deferred"><summary>Publishing checks</summary>{statusPanel}</details> : statusPanel}</div> : null}
    {isBio&&!flowEnabled&&!bioCustomizing&&!flowPreview&&!introOpen&&tourStep===0&&<button type="button" className="creative-help-link" onClick={()=>setIntroOpen(true)}>Need help editing?</button>}
    {introOpen&&!bioCustomizing&&!flowPreview&&<div className="creative-intro" role="region" aria-label="Getting started with editing"><strong>Make your website yours</strong><p>For your first edit, we recommend a computer or laptop. Start by choosing a page arrangement or colours, then make the website content your own and save. You can also edit on mobile.</p><div><button type="button" onClick={()=>finishIntro("desktop")}>Preview at desktop size</button><button type="button" onClick={()=>finishIntro("mobile")}>Continue editing</button><button type="button" onClick={()=>finishIntro()}>Skip</button></div></div>}
    {error && !bioCustomizing && <div className="easy-editing__error" role="alert"><p>{error}</p>{pendingImageRetry && <><button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={() => void retryPreparedImageUpload()}>Retry upload</button><button type="button" className="easy-editing__text-button" disabled={flowBusy} onClick={() => { setPendingImageRetry(null); setError("Prepared photo discarded. Your existing photo is unchanged."); }}>Discard prepared photo</button></>}</div>}
    {flowEnabled&&!bioCustomizing&&flowConflict==="current"&&<section className="flow-conflict-panel" role="region" aria-label="Draft conflict"><strong>Review newer changes</strong><p>Saving and publishing are paused. Download your current draft copy, then reload to review the newer saved version.</p><button type="button" onClick={exportFlowRecovery}>Download my draft copy</button><button type="button" disabled={flowBusy||Boolean(recoveryWarning)} onClick={()=>window.location.reload()}>Reload and review</button></section>}
    {flowEnabled&&!bioCustomizing&&!flowConflict&&resumeContext&&<div className="flow-resume-panel" role="group" aria-label="Resume previous editing session"><button type="button" disabled={flowBusy} onClick={restoreFlowContext}>Resume editing: {resumeContext.section ? labelForSection(sectionDefinitions.find(definition=>definition.type===resumeContext.section)||{type:resumeContext.section}) : "your last section"}</button><button type="button" onClick={()=>setResumeContext(null)}>Dismiss</button></div>}
{setupEnabled&&!smartStartDismissed&&!bioCustomizing&&!flowPreview&&!flowConflict&&smartStartSteps.length>0&&
      <details className="flow-smart-start" open={setupExpanded} onToggle={event=>setSetupExpanded(event.currentTarget.open)}>
        <summary className="flow-smart-start-summary"><span><strong>Website setup</strong><small>{completed} of {smartStartSteps.length} tasks completed</small></span><progress aria-label="Website setup progress" max={smartStartSteps.length} value={completed}/></summary>
        <div className="flow-smart-start-content">
        
        {next ? (
          <div className="flow-smart-start-next">
            <div>
              <strong>
                {next.status === "unsaved" || next.status === "error"
                  ? "Save your website changes"
                  : next.action}
              </strong>
              <small>Appears: {next.where}</small>
              <small>
                {next.status === "unsaved"
                  ? next.draftComplete
                    ? "This item is complete in your draft but has not been saved yet."
                    : "This detail changed after its last save. Save your changes before continuing."
                  : next.status === "error"
                    ? "The last save failed. Your previous saved website is unchanged."
                    : next.detail}
              </small>
            </div>
            <button
              type="button"
              className="flow-start-primary"
              disabled={flowBusy}
              onClick={() =>
                next.status === "unsaved" || next.status === "error"
                  ? void save()
                  : next.id === "services" && gymGuidedEnabled
                    ? confirmGymServices()
                    : void openSmartStartStep(next.id)
              }
            >
              {next.status === "unsaved" || next.status === "error"
                ? "Save now"
                : next.id === "services" && gymGuidedEnabled
                  ? "Review services"
                  : next.target === "products" && gymGuidedEnabled
                    ? "Open Gym Manager"
                    : "Edit " + next.label}
            </button>
          </div>
        ) : (
          <div className="flow-smart-start-next">
            <div>
              <strong>Website setup complete</strong>
              <small>
                Your essential details are saved. Review your website before publishing.
              </small>
            </div>
            <button
              type="button"
              className="flow-start-primary"
              disabled={flowBusy}
              onClick={toggleFlowPreview}
            >
              Preview website
            </button>
          </div>
        )}
        <div className="flow-smart-start-all">
          <strong>All setup steps</strong>
          <ul>
            {smartStartSteps.map((step) => (
              <li key={step.id}>
                <span
                  className="flow-setup-visual"
                  data-kind={step.id}
                  aria-hidden="true"
                >
                  <i />
                  <b />
                  <em />
                </span>
                <span className="flow-setup-copy">
                  {step.status === "saved" ? (
                    <details className="flow-setup-completed">
                      <summary>
                        <strong>{step.label}</strong>
                        <em>✓ Completed and saved</em>
                      </summary>
                      <small>Appears: {step.where}</small>
                      <small>{step.detail}</small>
                    </details>
                  ) : (
                    <>
                      <strong>{step.label}</strong>
                      <small>Appears: {step.where}</small>
                      <small>{step.detail}</small>
                      <em
                        className="flow-setup-status"
                        data-status={step.status}
                      >
                        {step.status === "unsaved"
                          ? step.draftComplete
                            ? "Completed in draft · Not saved"
                            : "Changed since the last save · Not saved"
                          : step.status === "error"
                            ? "Save failed · Previous saved content kept"
                            : "Needs attention"}
                      </em>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  className="flow-start-resume"
                  aria-label={
                    (step.savedComplete ? "Edit " : "Set up ") + step.label
                  }
                  disabled={flowBusy}
                  onClick={() =>
                    step.status === "unsaved" || step.status === "error"
                      ? void save()
                      : step.id === "services" && gymGuidedEnabled
                        ? confirmGymServices()
                        : void openSmartStartStep(step.id)
                  }
                >
                  {step.status === "unsaved" || step.status === "error"
                    ? "Save now"
                    : step.savedComplete
                      ? "Edit"
                      : step.id === "services" && gymGuidedEnabled
                        ? "Review"
                        : "Set up"}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <p>Only saved details count as complete. You can reopen this checklist and edit completed items at any time.</p>
      
        </div>
      </details>}
    {!bioCustomizing && <section ref={previewCanvasRef} className="easy-editing__canvas" aria-label="Website preview">
      <div className="easy-editing__canvas-hint">{flowEnabled&&flowPreview?"WEBSITE PREVIEW":"YOUR WEBSITE PREVIEW"} <span>{flowEnabled&&flowPreview?"Read-only preview · Return to editing to make changes":"Select text or photos to edit · Use Tab and Enter with a keyboard · Save your draft before leaving"}</span></div>
      {supportsSampleContent(manifest.packageId) && <div className="easy-editing__sample-tools"><EditorPreviewMode sample={showSampleImages} onChange={setShowSampleImages} disabled={saving||Boolean(uploading)}/>{!(flowEnabled&&flowPreview)&&<SampleReviewNotice packageId={manifest.packageId} document={document} displayDocument={display.document} onEditSection={openStackEditing} disabled={saving||Boolean(uploading)}/>}</div>}
      {Renderer ? <div ref={previewRootRef} className="easy-editing__render" onClickCapture={selectFromCanvas} onSubmitCapture={(event) => { event.preventDefault(); event.stopPropagation(); }} onDoubleClickCapture={(event) => { event.preventDefault(); event.stopPropagation(); }}><Renderer document={display.document} preview editorMode assetUrls={display.assetUrls}/>{previewAnchor && <div className={"easy-editing__preview-selection" + (previewAnchor.labelBelow ? " is-label-inside" : "")} aria-hidden="true" style={{ top: previewAnchor.top + "px", left: previewAnchor.left + "px", width: previewAnchor.width + "px", height: previewAnchor.height + "px" }}><span>Editing: {previewAnchor.label}</span></div>}</div> : <div className="easy-editing__preview-error" role="alert"><p>This website preview could not be loaded.</p><button type="button" className="easy-editing__secondary" onClick={()=>window.location.reload()}>Reload preview</button><button type="button" className="easy-editing__secondary" onClick={()=>flowPreview?toggleFlowPreview():exitEditor()}>{flowPreview?"Continue editing":exitLabel||"Back to My Sites"}</button></div>}
    </section>}
    
    {flowEnabled && !bioCustomizing && !flowPreview && !panelOpen && <nav className={"flow-studio-dock"+(gymGuidedEnabled?" flow-studio-dock--gym":"")} aria-label="Creative Studio tools">
      <button type="button" className="ss-editor-content-action"  onClick={openFlowContent} disabled={flowBusy}><PenLine size={22} aria-hidden="true"/><strong>Edit website</strong><small>Text, photos &amp; details</small></button>
      <button type="button" className="ss-editor-layout-action" data-creative-tour-target="layout"  onClick={openFlowDesign} disabled={flowBusy}><LayoutTemplate size={22} aria-hidden="true"/><strong>Appearance</strong><small>{rentalGuidedEnabled?"Colour palette":gymGuidedEnabled?"Gym colours":"Page arrangement & colours"}</small></button>
      <button type="button"  onClick={openFlowSections} disabled={flowBusy}><Layers size={22} aria-hidden="true"/><strong>Page sections</strong><small>Arrange, show or hide</small></button>
      {gymGuidedEnabled&&<button type="button" onClick={()=>void navigateToGymManager()} disabled={flowBusy||!gymManagerHref} title={!gymManagerHref?"Gym Manager is unavailable for this website":undefined}><Dumbbell size={22} aria-hidden="true"/><strong>Gym Manager</strong><small>{gymManagerHref?"Membership tools":"Unavailable for this website"}</small></button>}
      
    </nav>}
    {panelOpen && !bioCustomizing && <aside
      data-panel-mode={panelMode}
      className={"easy-editing__panel" + (panelMode === "stack" ? " is-stack-mode" : "")}
      role="dialog"
      tabIndex={-1}
      aria-labelledby="easy-editing-panel-title"
      aria-modal="true"
      ref={panelElementRef}
      onKeyDown={keepDialogFocus}
      style={{ "--easy-panel-x": panelOffset.x + "px", "--easy-panel-y": panelOffset.y + "px" }}
    >
      <div className="easy-editing__panel-head">
        <div className="easy-editing__panel-drag-handle" role="presentation" aria-hidden="true" onPointerDown={startPanelDrag} onPointerMove={movePanelDrag} onPointerUp={stopPanelDrag} onPointerCancel={stopPanelDrag}/><div className="easy-editing__panel-title"><h2 id="easy-editing-panel-title">{panelMode === "content" ? "Edit website" : panelMode === "sections" ? "Page sections" : panelMode === "settings" ? "Business information" : panelMode === "design" ? "Appearance" : panelMode === "stack" ? (activeStackDefinition ? labelForSection(activeStackDefinition) : "Page sections") : (selectedField ? elementTitle : "Edit selected item")}</h2><p>{panelMode === "content" ? "Choose text, photos or business details to update." : panelMode === "sections" ? "Arrange, show or hide parts of your website." : panelMode === "settings" ? "Update business operations and booking information." : panelMode === "design" ? (gymGuidedEnabled ? "Choose a ready-made colour palette for your gym website." : "Choose the colour palette for your rental website.") : panelMode === "stack" ? "Edit the details in this page section." : (selectedDefinition ? labelForSection(selectedDefinition) : "Choose an item in the website preview to edit it.")}</p></div>
        <button type="button" className="easy-editing__panel-close" aria-label={panelMode==="design"?"Cancel palette changes and close panel":"Close editing panel and return to preview"} title={panelMode==="design"?"Cancel palette changes":"Close panel"} disabled={flowBusy} onClick={()=>panelMode==="design"?cancelDesignChanges():requestPanelClose()}><X size={20} aria-hidden="true"/></button>
      </div>
      {!flowEnabled && panelMode !== "sections" && panelMode !== "content" && panelMode !== "settings" && <div className="easy-editing__mode-switch" role="group" aria-label="Easy Editing method">
        <button type="button" aria-pressed={panelMode === "element"} className={panelMode === "element" ? "is-active" : ""} onClick={() => setPanelMode("element")}>Edit selected item</button>
        <button type="button" aria-pressed={panelMode === "stack"} className={panelMode === "stack" ? "is-active" : ""} onClick={() => openStackEditing()}>Page sections</button>
      </div>}
      {(rentalDesignPanelEnabled||gymDesignPanelEnabled)&&<div className="easy-editing__panel-body flow-content-list"><p className="easy-editing__note">Preview the customer website colours here. Save colours to confirm; Cancel restores the previous appearance. Business details stay unchanged.</p>{!guidedPalettes(manifest.packageId).some(palette=>palette.id===guidedCurrentPalette(manifest.packageId,document))&&<p className="easy-editing__note" role="alert">The saved colour palette is not in this template’s current catalogue. Your current website colours are preserved until you choose a supported palette.</p>}<div className="guided-palettes guided-palettes--creative" role="group" aria-label={gymGuidedEnabled?"Gym website colour palettes":"Rental website colour palettes"}>{guidedPalettes(manifest.packageId).map(palette=>{const selected=guidedCurrentPalette(manifest.packageId,document)===palette.id;return <button type="button" key={palette.id} className={selected?"is-selected":""} aria-pressed={selected} aria-label={palette.label+(selected?", selected":"")} style={{"--palette-background":palette.background,"--palette-surface":palette.surface||palette.background,"--palette-foreground":palette.foreground,"--palette-accent":palette.accent||palette.foreground,"--palette-accent-text":palette.accentText||palette.background}} disabled={flowBusy} onClick={()=>setDocument(current=>applyGuidedPalette(manifest.packageId,current,palette.id))}><span className="guided-palette-preview" aria-hidden="true"><span className="guided-palette-preview-heading">Aa <i/></span><span className="guided-palette-preview-surface"><b>Website title</b><i/><em/></span><span className="guided-palette-preview-action">Explore</span></span><span className="guided-palette-name">{palette.label}</span>{selected&&<span className="guided-palette-selected"><Check size={13} strokeWidth={3} aria-hidden="true"/> Selected</span>}</button>;})}</div><button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={()=>setDocument(current=>resetGuidedPalette(manifest.packageId,current))}>Reset to default colours</button>{gymDesignPanelEnabled?<div className="flow-content-list easy-editing__design-subsection"><h3>Home page appearance</h3><p className="easy-editing__note">Choose how the first part of your website looks. Adjust your main photo, heading, buttons and mobile arrangement.</p><button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={()=>openStackEditing("hero")}>Customize home page appearance <span aria-hidden="true">›</span></button></div>:null}</div>}
      {panelMode==="settings"&&<div className="easy-editing__panel-body flow-content-list">{sectionDefinitions.filter(definition=>(rentalGuidedEnabled?["fleet","guide"]:gymGuidedEnabled?["header","contact_info","footer"]:["identity","header","contact_info","footer","location","business","settings"]).includes(definition.type)).map(definition=><button type="button" className="easy-editing__secondary" key={definition.type} disabled={flowBusy} onClick={()=>openStackEditing(definition.type)}>{labelForSection(definition)}<span aria-hidden="true">›</span></button>)}<p className="easy-editing__note">{rentalGuidedEnabled?"These settings control pickup and booking instructions. They do not manage live bookings or payments.":gymGuidedEnabled?"These settings change only the contact details shown on your website. The Gym Manager profile controls member registration and operational reminders; the two profiles do not sync automatically. Open Gym Manager to update its profile.":"These settings change the information shown on your website. They do not manage bookings or business operations."}</p><ThemeToggleButton className="easy-editing__secondary" />{gymGuidedEnabled&&gymManagerHref?<button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={async()=>{const saved=await save();if(saved)window.location.assign(gymManagerHref);}}>Open Gym Manager →</button>:null}</div>}
      {panelMode==="content"&&<div className="easy-editing__panel-body flow-content-list"><button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={openFlowSettings}>Business information<span aria-hidden="true">›</span></button>{flowHasItems&&<button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={openFlowItems}>{manifest.packageId===SKILL_PACKAGE?"Your courses":gymGuidedEnabled?"Membership plans":"Your products"}<span aria-hidden="true">›</span></button>}{flowHasForm&&<button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={()=>openStackEditing("enquiry_form")}>Edit form<span aria-hidden="true">›</span></button>}{quickContent.map(entry=><button type="button" className="easy-editing__secondary" key={entry.type+entry.path} disabled={flowBusy} onClick={()=>openQuickContent(entry)}>{entry.label}<span aria-hidden="true">›</span></button>)}<button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={()=>openStackEditing()}>All content and photos<span aria-hidden="true">›</span></button></div>}
      {flowEnabled && panelMode === "element" && <button type="button" className="easy-editing__text-button" onClick={returnFromStack} disabled={flowBusy}>← Back to {panelReturnMode === "settings" ? "Business info" : panelReturnMode === "content" ? "Edit website" : "Page sections"}</button>}
      {flowEnabled && panelMode === "stack" && <button type="button" className="easy-editing__text-button" onClick={returnFromStack} disabled={flowBusy}>← Back to {panelReturnMode === "settings" ? "Business info" : panelReturnMode === "content" ? "Edit website" : "Page sections"}</button>}
      {panelMode === "sections" && <div className="easy-editing__panel-body flow-section-list">
        <div className="flow-section-filter" role="group" aria-label="Show or hide a part of your website">{["visible","hidden"].map(value=><button type="button" key={value} aria-pressed={flowSectionFilter===value} onClick={()=>setFlowSectionFilter(value)}>{value==="visible"?"On your website":"Hidden sections"} ({document.sections.filter(item=>sectionDefinitions.some(d=>d.type===item.type)&&(item.enabled===false)===(value==="hidden")).length})</button>)}</div>
        {hiddenSectionUndo&&<div className="flow-section-undo" role="status"><span>{hiddenSectionUndo.label} hidden.</span><button type="button" className="easy-editing__secondary" disabled={flowBusy||JSON.stringify(document)!==hiddenSectionUndo.afterSerialized} onClick={()=>{if(JSON.stringify(document)===hiddenSectionUndo.afterSerialized){undo();setNotice(hiddenSectionUndo.label+" restored.");}setHiddenSectionUndo(null);}}>Undo</button></div>}
        {document.sections.filter(section=>(section.enabled===false)===(flowSectionFilter==="hidden")).map(section=>{
          const definition=sectionDefinitions.find(d=>d.type===section.type);
          if(!definition)return null;
          const expanded=expandedFlowSection===section.id,state=expanded?flowSectionState(document,manifest,section.id):flowSectionRowState(document,manifest,section.id,false);
          const mutate=fn=>{if (operationRef.current) return;setDocument(current=>fn(current,manifest,section.id));};
          return <div className="flow-section-row" key={section.id}>
            <button type="button" className="flow-section-title" aria-expanded={expanded} onClick={()=>setExpandedFlowSection(expanded?"":section.id)}><span>{state.required&&<Lock size={13} aria-label="Required section"/>}<strong>{labelForSection(definition)}</strong><small>{state.required?"Required section":section.enabled===false?"Hidden · Content preserved":"On your website"}</small></span><span aria-hidden="true">{expanded?<ChevronDown size={17}/>:<ChevronRight size={17}/>}</span></button>
            {expanded&&<div className="flow-section-controls">
              <button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={()=>openStackEditing(definition.type)}>Edit this section</button>{flowHasItems&&section.type===flowItemType&&<button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={openFlowItems}>{manifest.packageId===SKILL_PACKAGE?"Manage courses":gymGuidedEnabled?"Manage membership plans":"Manage products"}</button>}
              {section.enabled!==false&&<><button type="button" className="easy-editing__secondary" title={!state.canMoveUp?"This section is already at the top of the page":undefined} aria-label={"Move "+labelForSection(definition)+" up"} disabled={flowBusy||!state.canMoveUp} onClick={()=>mutate((d,m,id)=>moveFlowSection(d,m,id,"up"))}>↑ Move up</button><button type="button" className="easy-editing__secondary" title={!state.canMoveDown?"This section is already at the bottom of the page":undefined} aria-label={"Move "+labelForSection(definition)+" down"} disabled={flowBusy||!state.canMoveDown} onClick={()=>mutate((d,m,id)=>moveFlowSection(d,m,id,"down"))}>↓ Move down</button></>}
              {section.enabled!==false&&(!state.canMoveUp||!state.canMoveDown)&&<p className="easy-editing__note">{!state.canMoveUp?"This section is already at the top of the page.":"This section is already at the bottom of the page."}</p>}
              {!state.required&&<button type="button" className="easy-editing__secondary" disabled={flowBusy||(section.enabled===false?!state.canRestore:!state.canHide)} onClick={()=>{if(section.enabled===false){mutate((d,m,id)=>changeFlowSectionVisibility(d,m,id,true));setNotice(labelForSection(definition)+" is back on your website.");setHiddenSectionUndo(null);}else{const after=changeFlowSectionVisibility(document,manifest,section.id,false);setDocument(after);setHiddenSectionUndo({afterSerialized:JSON.stringify(after),label:labelForSection(definition)});setNotice(labelForSection(definition)+" hidden.");}setExpandedFlowSection("");}}>{section.enabled===false?"Show on website":"Hide from website"}</button>}
              {state.links.length>0&&section.enabled!==false&&!state.required&&<div className="flow-section-linked"><p className="easy-editing__note">This section is linked from {Array.from(new Set(state.links.map(link=>sectionDefinitions.find(item=>item.type===link.type)?.type).filter(Boolean))).map(type=>labelForSection(sectionDefinitions.find(item=>item.type===type))).join(", ")}. Review those links before hiding it.</p><button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={()=>openStackEditing(state.links[0].type)}>Review linked sections</button></div>}
              {state.required&&<p className="easy-editing__note">This template requires this section. Its content can still be edited.</p>}
            </div>}
          </div>;
        })}
        {!document.sections.some(item=>sectionDefinitions.some(d=>d.type===item.type)&&(item.enabled===false)===(flowSectionFilter==="hidden"))&&<div className="flow-section-empty"><p className="easy-editing__note">{flowSectionFilter==="hidden"?"No hidden sections.":"No visible sections."}</p><button type="button" className="easy-editing__secondary" onClick={()=>setFlowSectionFilter(flowSectionFilter==="visible"?"hidden":"visible")}>{flowSectionFilter==="visible"?"View hidden sections":"View sections on your website"}</button></div>}
      </div>}
      {panelMode === "element" && selectedField && selectedSection && <div className="easy-editing__panel-body">
        <p className="easy-editing__field-location">Editing in <strong>{labelForSection(selectedDefinition)}</strong></p>
        <div className="easy-editing__field"><label htmlFor={"easy-element-" + activeElementField?.id}>{activeElementField?.label || humanize(activeElementField?.id || selectedField.id)}</label>
          <EasyField
            field={activeElementField}
            value={selectedValue}
            id={"easy-element-" + activeElementField?.id}
            assetUrls={effectiveAssetUrls}
            uploading={isUploadingField(uploading, selection.sectionType, selectedField.path, selectedItemField ? selection.itemId : null, selectedItemField?.id)}
            uploadingIdentity={uploading?.sectionType === selection.sectionType && uploading?.path === selectedField.path ? uploading : null}
            uploadDisabled={Boolean(uploading) || Boolean(pendingImageRetry)}
            editingDisabled={saving}
            onChange={(value) => {
              if (selectedItemField && selectedItem) {
                updateCollectionField(selection.sectionType, selectedField.path, selectedField, selection.itemId, selectedItemField.id, value);
              } else updateField(selection.sectionType, selectedField.path, value);
            }}
            onUpload={(event,altText) => selectedItemField
              ? uploadCollection(selection.sectionType, selectedField.path, event, selection.itemId, selectedItemField.id, altText)
              : upload(selection.sectionType, selectedField.path, event, altText)}
            onUploadCollection={(event, itemId, itemFieldId, altText) => uploadCollection(selection.sectionType, selectedField.path, event, itemId, itemFieldId, altText)}
            onAdjust={(altText) => {
              const applyValue = assetId => selectedItemField && selectedItem
                ? updateCollectionField(selection.sectionType, selectedField.path, selectedField, selection.itemId, selectedItemField.id, assetId)
                : updateField(selection.sectionType, selectedField.path, assetId);
              adjustExistingPhoto(selection.sectionType, selectedField.path, selectedValue, applyValue, selectedItemField ? { itemId: selection.itemId } : null, altText);
            }}
            onAdjustCollection={(itemId, itemFieldId, assetId, altText) => {
              const target = collectionUploadTarget(selection.sectionType, selectedField.path, itemId, itemFieldId);
              if (!target) return;
              adjustExistingPhoto(selection.sectionType, target.imagePath, assetId, nextAssetId => updateCollectionField(selection.sectionType, selectedField.path, target.field, itemId, itemFieldId, nextAssetId), { itemId, fieldPath: selectedField.path, itemFieldId }, altText);
            }}
          />
          {selectedFieldIssues.map((issue,index)=><small className="easy-editing__field-error" role="alert" key={issue.path+index}>{issue.message}</small>)}
          {!selectedItemField&&selection.sectionType==="header"&&selectedField.path==="props.brandName"&&renderBrandSync()}
          {!selectedItemField&&flowEnabled&&manifest.packageId==="tpl_biostudio_v1"&&selection.sectionType==="contact_info"&&selectedField.path==="props.whatsapp"&&<small className="easy-editing__note">Product and contact WhatsApp buttons use this number automatically.</small>}
        </div>
        {flowHasItems&&selection.sectionType===flowItemType&&<button type="button" className="easy-editing__secondary" disabled={flowBusy} onClick={openFlowItems}>{manifest.packageId===SKILL_PACKAGE?"Manage courses":gymGuidedEnabled?"Manage membership plans":"Manage products"}</button>}
        {!flowEnabled && <button type="button" className="easy-editing__text-button" onClick={() => openStackEditing(selection.sectionType)}>Edit all {labelForSection(selectedDefinition).toLowerCase()} details</button>}
      </div>}
      {panelMode === "element" && (!selectedField || !selectedSection) && <div className="easy-editing__panel-body"><p className="easy-editing__note">Choose text, a photo or another supported item in the website preview to edit it.</p><button type="button" className="easy-editing__secondary" onClick={openFlowContent} disabled={flowBusy}>Choose content</button><button type="button" className="easy-editing__text-button" onClick={()=>closePanel(true)} disabled={flowBusy}>Close panel</button></div>}
      {panelMode === "stack" && <>
        <label className="easy-editing__section-search"><span>Find a page section</span><input type="search" value={sectionSearchQuery} onChange={event=>setSectionSearchQuery(event.target.value)} placeholder="Search sections" disabled={flowBusy}/> </label>
        {sectionSearchQuery.trim()&&!sectionDefinitions.some(definition=>labelForSection(definition).toLowerCase().includes(sectionSearchQuery.trim().toLowerCase()))&&<p className="easy-editing__note" role="status">No page sections match “{sectionSearchQuery}”.</p>}
        <nav className="easy-editing__section-tabs" aria-label="Page sections">
          {sectionDefinitions.filter(definition=>labelForSection(definition).toLowerCase().includes(sectionSearchQuery.trim().toLowerCase())).map((definition) => {
            const section = document.sections.find((item) => item.type === definition.type);
            if (!section) return null;
            const active = activeStackDefinition?.type === definition.type;
            return <button type="button" key={definition.type} className={active ? "is-active" : ""} aria-current={active ? "true" : undefined} disabled={flowBusy} onClick={() => selectStackSection(definition.type)}>
              <span>{labelForSection(definition)}</span>
              {section.enabled === false && <small>Hidden</small>}
            </button>;
          })}
        </nav>
        {activeStackDefinition && activeStackSection ? <div className="easy-editing__panel-body">
          <div className="easy-editing__stack-heading"><div><h3>{labelForSection(activeStackDefinition)}</h3></div>
            {!flowEnabled && activeStackDefinition.required === false && <label className="easy-editing__visibility"><input type="checkbox" checked={activeStackSection.enabled !== false} disabled={saving||Boolean(uploading)||(flowEnabled&&!(activeStackSection.enabled===false?flowSectionState(document,manifest,activeStackSection.id).canRestore:flowSectionState(document,manifest,activeStackSection.id).canHide))} onChange={(event) => { if (saving||operationRef.current) return; const visible=event.target.checked;setDocument((current) => flowEnabled?changeFlowSectionVisibility(current,manifest,activeStackSection.id,visible):({ ...current, sections: current.sections.map((item) => item.type === activeStackDefinition.type ? { ...item, enabled: visible }  : item) })); }}/><span>{activeStackSection.enabled === false ? "Show this part" : "This part is shown"}</span></label>}
          </div>
          {flowHasForm&&activeStackDefinition.type==="enquiry_form"?<FlowFormEditor key={activeStackSection.id} document={document} manifest={manifest} setDocument={setDocument} busy={flowBusy}/>:activeStackFields.map((field) => renderField(activeStackDefinition, field))}
          {!flowHasForm&&activeStackFields.length === 0 && <p className="easy-editing__note">There are no details to change here yet. Your current design is kept.</p>}
        </div> : <div className="easy-editing__panel-body"><p className="easy-editing__note">This part is not currently on your website.</p><button type="button" className="easy-editing__secondary" onClick={returnFromStack} disabled={flowBusy}>Return to page sections</button></div>}
      </>}
      <footer className={"easy-editing__panel-footer"+(panelMode==="design"?" easy-editing__panel-footer--design":"")}>{panelMode==="design"?<><span>{issues.length>0?"Fix the highlighted website details before saving colours.":"Preview your choice, then save it to your website."}</span><button type="button" className="easy-editing__cancel" disabled={flowBusy} onClick={cancelDesignChanges}>Cancel</button><button type="button" className="easy-editing__apply" disabled={saving||Boolean(uploading)||issues.length>0} onClick={async()=>{if(await save()){designPaletteBeforeOpenRef.current=null;closePanel();}}}>Save colours</button></>:<><span>{issues.length>0?"Fix the highlighted website details before saving.":"Your changes are saved before this panel closes."}</span><button type="button" disabled={saving||Boolean(uploading)||issues.length>0} onClick={async()=>{if(await save())closePanel();}}>Save &amp; close</button></>}</footer>
    </aside>}
    {bioCustomizing && <StackModeErrorBoundary onClose={bioNav.exit}><StackModeDirectWorkspace manifest={manifest} document={document} setDocument={setDocument} assetUrls={effectiveAssetUrls} Renderer={Renderer} onClose={bioNav.exit} previewDevice={previewDevice} onPreviewDeviceChange={setPreviewDevice} showSampleImages={showSampleImages} onShowSampleImagesChange={setShowSampleImages} bioNav={bioNav} bioTools={{savedLook:flowEnabled?flowSavedLook:null,onSaveLook:flowEnabled?setFlowSavedLook:undefined,onEditBrand:flowEnabled?updateBrand:undefined,onDoneItem:async()=>{if(await save())bioNav.back();},onEditContent:type=>{bioNav.exit();openStackEditing(type);},uploadPhoto:uploadBioPhoto,saving,busy:saving||Boolean(uploading),uploadError:error,canUndo,canRedo,undo,redo,isDirty,recoveryWarning:flowConflict?"A newer saved draft exists. Return to Creative Studio to review.":recoveryWarning,flowStatus:flowEnabled?flowSaveStatus({online:flowOnline,dirty:isDirty,protectedDraft:Boolean(recoveryScope)&&!recoveryWarning,busy:saving,conflict:flowConflict,failed:flowSaveFailed}):undefined,recoveryProtected:Boolean(recoveryScope)&&!recoveryWarning}}/></StackModeErrorBoundary>}
    {tourStep>0&&!flowPreview&&!introOpen&&!(isBio&&bioNav.crop)&&<aside className="creative-tour" role="region" aria-label="Editing tutorial"><div className="creative-tour-copy" role="status" aria-live="polite" aria-atomic="true"><small>GETTING STARTED · {tourStep} OF 4</small><strong>{["","Start with Design","Explore your website","Return to Creative Studio","Save your changes"][tourStep]}</strong><p>{["","Open Design to choose how your website parts are arranged before changing the words and photos.","Tap a part of your website to edit it, or use the design tools. Changes are yours to keep or undo.","Choose Done when ready. Your selected preview device will remain the same.","Use Save changes to store your draft. Publishing is a separate action."][tourStep]}</p></div><div className="creative-tour-actions">{tourStep===1?<button type="button" disabled={saving||Boolean(uploading)} onClick={()=>{closePanel();bioNav.navigate("hub");}}>Open Design</button>:tourStep===2?<button type="button" onClick={()=>setTourStep(3)}>Next</button>:tourStep===3?<button type="button" disabled={saving||Boolean(uploading)} onClick={()=>bioNav.exit()}>Return to editor</button>:<button type="button" onClick={finishTour}>Finish tutorial</button>}<button type="button" onClick={finishTour}>Skip tutorial</button></div></aside>}
    {imageStudioRequest && <ImageStudio file={imageStudioRequest.file} sourceUrl={imageStudioRequest.sourceUrl} ratio={imageStudioRequest.ratio} initialMode={imageStudioRequest.initialMode} initialPositionY={imageStudioRequest.initialPositionY} profileMaxLongEdge={imageStudioRequest.profileMaxLongEdge} onCancel={() => finishImageAdjustment(null)} onApply={finishImageAdjustment} />}
    {stackModeOpen && <StackModeErrorBoundary onClose={() => setStackModeOpen(false)}><StackModeDirectWorkspace manifest={manifest} document={document} setDocument={setDocument} assetUrls={effectiveAssetUrls} Renderer={Renderer} onUploadImage={onUploadImage} onAssetUploaded={(result) => setAssetUrls((current) => ({ ...current, [result.assetId]: result.publicUrl }))} onClose={() => setStackModeOpen(false)} /></StackModeErrorBoundary>}
    {isBio&&recoveryWarning&&!bioCustomizing&&<div className="easy-editing__validation" role="status">{recoveryWarning}</div>}
    {issues.length > 0 && <div className="easy-editing__validation" role="region" aria-label="Website details to fix"><strong>{issues.length} {issues.length===1?"issue needs":"issues need"} attention</strong>{issues.slice(0, showAllValidationIssues ? issues.length : 4).map((issue, index) => <button type="button" key={issue.path + index} onClick={() => openValidationIssue(issue)} disabled={flowBusy}><span>{validationIssueLabel(issue)}: {issue.message}</span><span aria-hidden="true">Fix ›</span></button>)}{issues.length>4&&<button type="button" className="easy-editing__validation-more" onClick={()=>setShowAllValidationIssues(value=>!value)} disabled={flowBusy}>{showAllValidationIssues?"Show fewer issues":"View all "+issues.length+" issues"}</button>}</div>}
    {panelCloseDialogOpen&&<div className="ss-exit-dialog-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setPanelCloseDialogOpen(false);}}>
      <section className="ss-exit-dialog" role="dialog" aria-modal="true" tabIndex={-1} autoFocus aria-labelledby="ss-panel-close-title" aria-describedby="ss-panel-close-description" onKeyDown={event=>{if(event.key==="Escape")setPanelCloseDialogOpen(false);keepDialogFocus(event);}}>
        <p className="ss-exit-dialog-kicker">UNSAVED WEBSITE CHANGES</p>
        <h2 id="ss-panel-close-title">Save before closing this panel?</h2>
        <p id="ss-panel-close-description">Your last saved website remains safe. Save your latest edits before returning to the preview.</p>
        {issues.length>0&&<p role="alert">{issues.length} required content {issues.length===1?"fix":"fixes"} remain. <button type="button" onClick={()=>{panelCloseTriggerRef.current=null;setPanelCloseDialogOpen(false);openValidationIssue(issues[0]);}}>Fix issues</button></p>}
        {error&&<p role="alert">{error}</p>}
        <div className="ss-exit-dialog-actions">
          <button type="button" disabled={flowBusy} onClick={()=>setPanelCloseDialogOpen(false)}>Continue editing</button>
          <button type="button" className="ss-exit-dialog-primary" disabled={flowBusy||issues.length>0} onClick={async()=>{if(await save())closePanel(true);}}>{saving?"Saving…":flowSaveFailed?"Retry save & close":"Save & close"}</button>
        </div>
      </section>
    </div>}
    {gymServicesReviewOpen&&<div className="ss-exit-dialog-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setGymServicesReviewOpen(false);}}>
      <section className="ss-exit-dialog flow-service-review" role="dialog" aria-modal="true" tabIndex={-1} autoFocus aria-labelledby="gym-service-review-title" aria-describedby="gym-service-review-description" onKeyDown={event=>{if(event.key==="Escape")setGymServicesReviewOpen(false);keepDialogFocus(event);}}>
        <p className="ss-exit-dialog-kicker">WEBSITE SETUP</p>
        <h2 id="gym-service-review-title">Review your services</h2>
        <p id="gym-service-review-description">Check the service names customers will see on your gym website. Confirm only the services that are listed correctly.</p>
        <ul className="flow-service-review-list">{(document.sections.find(section=>section.type==="services")?.props?.items||[]).filter(item=>typeof item?.id==="string"&&typeof item?.title==="string"&&item.title.trim().length>=2).map(item=><li key={item.id}><strong>{item.title}</strong></li>)}</ul>
        <div className="ss-exit-dialog-actions">
          <button type="button" onClick={()=>setGymServicesReviewOpen(false)}>Cancel</button>
          <button type="button" onClick={()=>{const trigger=gymServicesTriggerRef.current;gymServicesTriggerRef.current=null;setGymServicesReviewOpen(false);openStackEditing("services");panelOpenerRef.current=trigger;panelReturnModeRef.current="content";setPanelReturnMode("content");}}>Edit services</button>
          <button type="button" className="ss-exit-dialog-primary" disabled={!(document.sections.find(section=>section.type==="services")?.props?.items||[]).some(item=>typeof item?.id==="string"&&typeof item?.title==="string"&&item.title.trim().length>=2)} onClick={applyGymServicesConfirmation}>Confirm these services</button>
        </div>
      </section>
    </div>}
    {storedConflictDialogOpen ? <div className="ss-exit-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setStoredConflictDialogOpen(false); }}>
      <section className="ss-exit-dialog" role="dialog" aria-modal="true" tabIndex={-1} autoFocus aria-labelledby="ss-recovery-dialog-title" aria-describedby="ss-recovery-dialog-description" onKeyDown={(event) => { if (event.key === "Escape") setStoredConflictDialogOpen(false); keepDialogFocus(event); }}>
        <p className="ss-exit-dialog-kicker">DRAFT RECOVERY</p>
        <h2 id="ss-recovery-dialog-title">Use the newer saved draft?</h2>
        <p id="ss-recovery-dialog-description">Your newer saved website will replace the older edits stored in this browser tab. Those unsaved edits will be lost if you continue. Download the recovery copy first if you need it.</p>
        <div className="ss-exit-dialog-actions">
          <button type="button" onClick={() => setStoredConflictDialogOpen(false)}>Keep my edits</button>
          <button type="button" className="ss-exit-dialog-primary" onClick={confirmStoredConflict}>Use newer saved draft</button>
        </div>
      </section>
    </div> : null}
    {exitDialogOpen ? <div className="ss-exit-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving && !uploading) setExitDialogOpen(false); }}>
      <section className="ss-exit-dialog" role="dialog" aria-modal="true" tabIndex={-1} autoFocus aria-labelledby="ss-exit-dialog-title" aria-describedby="ss-exit-dialog-description" onKeyDown={(event) => { if (event.key === "Escape" && !saving && !uploading) setExitDialogOpen(false); keepDialogFocus(event); }}>
        <p className="ss-exit-dialog-kicker">UNSAVED CHANGES</p>
        <h2 id="ss-exit-dialog-title">Leave the editor?</h2>
        <p id="ss-exit-dialog-description">Your last saved website remains safe. Save your latest edits before returning to My Sites, or discard only the unsaved changes.</p>
        {issues.length>0&&<p role="alert">{issues.length} required content {issues.length===1?"fix":"fixes"} remain. <button type="button" onClick={()=>{setExitDialogOpen(false);openValidationIssue(issues[0]);}}>Fix issues before saving</button></p>}
        {error&&<p role="alert">{error}</p>}
        <div className="ss-exit-dialog-actions">
          <button type="button" disabled={saving || Boolean(uploading)} onClick={() => setExitDialogOpen(false)}>Continue editing</button>
          <button type="button" className="ss-exit-dialog-danger" disabled={saving || Boolean(uploading)} onClick={discardAndExit}>Discard unsaved changes</button>
          <button type="button" className="ss-exit-dialog-primary" disabled={saving || Boolean(uploading)||issues.length>0} onClick={() => void saveAndExit()}>{saving ? "Saving…" : flowSaveFailed?"Retry save & exit":"Save & exit"}</button>
        </div>
      </section>
    </div> : null}
  </main>;
}