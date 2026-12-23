"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import EasyEditingTemplateEditor from "@/site-studio/editor/EasyEditingTemplateEditor.jsx";
import { bioTabStorage, readBioRecovery } from "@/site-studio/packages/bio-studio/draft-recovery.js";
import { validateSiteDocument } from "@/site-studio/schema/validate-site-document.js";
import PublicationControls, { isDraftAlreadyPublished } from "./publication-controls";
import TemplatePreviewRenderer from "./template-renderers";
import { getTemplatePackage } from "./template-registry";
import type { SiteDocument } from "./template-types";
import { mapSiteAssetReferences, toEditorAssetReference } from "./original-editor-asset-refs";
import { MAX_SITE_DRAFT_BYTES, SITE_DRAFT_WARNING_BYTES, measureSiteDraftBytes } from "@/features/sites/draft-size";
type RecoveryStatus = "none" | "conflict" | "invalid" | "unavailable";
type AssetRecord = { id: string; signedUrl: string | null };
type AssetListResponse = { assets?: AssetRecord[]; nextOffset?: number | null; error?: string };
type GymPlanPreview = { id: string; name: string; duration_months: number; price_inr: number };
type GymPlanListResponse = { items?: GymPlanPreview[]; hasMore?: boolean; error?: string };
type SaveResponse = { revision?: number; updatedAt?: string; currentRevision?: number; message?: string; error?: string };
type PublishReadiness = { canPublish: boolean; publicationEnabled: boolean; currentPublicationVersion: number | null; blockers: string[] };
export interface OriginalEditorWorkspaceProps {
  templateId: string; initialDocument: SiteDocument; siteId: string; initialRevision: number; deletionPending?: boolean; returnTo?: string;
}
export default function OriginalEditorWorkspace({ templateId, initialDocument, siteId, initialRevision, deletionPending = false, returnTo = "/dashboard" }: OriginalEditorWorkspaceProps) {
  const router = useRouter();
  const template = getTemplatePackage(templateId);
  const editorInitialDocument = useMemo(() => mapSiteAssetReferences(initialDocument, "editor"), [initialDocument]);
  // Pass the untouched package schema to the original Unified Studio editor.
  // The editor builds its own editing contract internally; adapting here as well
  // would apply the legacy adapter twice and can strip original editor metadata.
  const manifest = useMemo(() => template ? ({
    ...template.schema, packageId: template.manifest.id, name: template.manifest.name,
  }) : null, [template]);
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [assetLoading, setAssetLoading] = useState(true);
  const [assetError, setAssetError] = useState("");
  const [assetReload, setAssetReload] = useState(0);
  const [membershipPlans, setMembershipPlans] = useState<GymPlanPreview[]>([]);
  const [membershipPlansReload, setMembershipPlansReload] = useState(0);
  const [membershipPlansStatus, setMembershipPlansStatus] = useState<"loading" | "loaded" | "unavailable">(() => templateId === "tpl_gym_membership_manager_v1" ? "loading" : "loaded");
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveredDocument, setRecoveredDocument] = useState<SiteDocument>();
  const [recoveryStatus, setRecoveryStatus] = useState<RecoveryStatus>("none");
  const [revision, setRevision] = useState(initialRevision);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [documentValid, setDocumentValid] = useState(() => Boolean(manifest && validateSiteDocument(editorInitialDocument, manifest).length === 0));
  const [saving, setSaving] = useState(false);
  const [draftSizeWarning, setDraftSizeWarning] = useState("");
  const [publicationRefreshKey, setPublicationRefreshKey] = useState(0);
  const [showPublicationControls, setShowPublicationControls] = useState(true);
  const revisionRef = useRef(initialRevision);
  const lastSavedEditorDocument = useRef(JSON.stringify(editorInitialDocument));
  const recoveryScope = "bringmyweb:site-studio:v1:" + siteId;
  useEffect(() => {
    try { window.sessionStorage.removeItem("bringmyweb:create-site:" + templateId); } catch { /* storage may be unavailable */ }
  }, [templateId]);
  useEffect(() => {
    revisionRef.current = initialRevision;
    lastSavedEditorDocument.current = JSON.stringify(editorInitialDocument);
  }, [initialRevision, editorInitialDocument]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    (async () => {
      const allAssets: AssetRecord[] = [];
      let offset = 0;
      while (true) {
        const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/assets?offset=" + offset, { cache: "no-store", signal: controller.signal });
        const result = await response.json() as AssetListResponse;
        if (!response.ok || !Array.isArray(result.assets)) throw new Error(result.error ?? "The website's images could not be loaded.");
        allAssets.push(...result.assets);
        if (typeof result.nextOffset !== "number") break;
        offset = result.nextOffset;
      }
      const urls = Object.fromEntries(allAssets
        .filter((asset) => typeof asset.id === "string")
        .map((asset): [string, string] => [toEditorAssetReference(asset.id), "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(asset.id) + "/image"]));
      if (active) { setAssetUrls(urls); setAssetError(""); }
    })()
      .catch((cause: unknown) => {
        if (active) setAssetError(cause instanceof Error && cause.name === "AbortError"
          ? "Image loading took too long. You can keep editing and retry the media library."
          : cause instanceof Error ? cause.message : "The website's images could not be loaded.");
      })
      .finally(() => { window.clearTimeout(timeout); if (active) setAssetLoading(false); });
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [siteId, assetReload]);
  useEffect(() => {
    const refreshPlans = () => setMembershipPlansReload((value) => value + 1);
    window.addEventListener("focus", refreshPlans);
    window.addEventListener("pageshow", refreshPlans);
    return () => {
      window.removeEventListener("focus", refreshPlans);
      window.removeEventListener("pageshow", refreshPlans);
    };
  }, []);
  useEffect(() => {
    if (templateId !== "tpl_gym_membership_manager_v1") return;
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    (async () => {
      const allPlans: GymPlanPreview[] = [];
      let offset = 0;
      while (true) {
        const response = await fetch("/api/gym/" + encodeURIComponent(siteId) + "?collection=plans&offset=" + offset + "&limit=100", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json() as GymPlanListResponse;
        if (!response.ok || !Array.isArray(result.items)) throw new Error(result.error ?? "Gym membership plans could not be loaded.");
        allPlans.push(...result.items);
        if (result.hasMore !== true) break;
        offset += result.items.length;
        if (result.items.length === 0) throw new Error("Gym membership plan pagination returned an empty page.");
      }
      if (active) {
        setMembershipPlans(allPlans);
        setMembershipPlansStatus("loaded");
      }
    })().catch(() => {
      if (active) {
        setMembershipPlans([]);
        setMembershipPlansStatus("unavailable");
      }
    }).finally(() => window.clearTimeout(timeout));
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [templateId, siteId, membershipPlansReload]);
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (!manifest || !template) { setRecoveryReady(true); return; }
      const assessment = readBioRecovery(bioTabStorage(), recoveryScope, initialRevision, editorInitialDocument);
      if (assessment.status === "recovered" && validateSiteDocument(assessment.document, manifest).length === 0) {
        setRecoveredDocument(assessment.document as SiteDocument); setRecoveryStatus("none");
      } else {
        setRecoveredDocument(undefined);
        setRecoveryStatus(assessment.status === "recovered" ? "invalid" :
          assessment.status === "conflict" || assessment.status === "invalid" || assessment.status === "unavailable" ? assessment.status : "none");
      }
      setRecoveryReady(true);
    });
    return () => { active = false; };
  }, [manifest, template, recoveryScope, initialRevision, editorInitialDocument]);
  const Renderer = useMemo(() => template ? function OriginalTemplateRenderer({ document, assetUrls: rendererAssetUrls, customerTest, onCustomerTest }: { document: SiteDocument; assetUrls?: Record<string, string>; customerTest?: boolean; onCustomerTest?: () => void }) {
    return <TemplatePreviewRenderer templateId={template.manifest.id} document={document} assetUrls={rendererAssetUrls} includeSampleContent={false} customerTest={customerTest} onCustomerTest={onCustomerTest} membershipPlans={membershipPlans} membershipPlansStatus={membershipPlansStatus} />;
  } : null, [template, membershipPlans, membershipPlansStatus]);
  const onSave = useCallback(async (editorDocument: SiteDocument) => {
    const serialized = JSON.stringify(editorDocument);
    if (serialized === lastSavedEditorDocument.current) return { revision: revisionRef.current };
    setSaving(true);
    let saveTimeout: number | undefined;
    try {
      const storageDocument = mapSiteAssetReferences(editorDocument, "storage");
      const draftBytes = measureSiteDraftBytes(storageDocument);
      if (draftBytes === null) throw new Error("The draft could not be measured as valid JSON. Your last saved version remains unchanged.");
      if (draftBytes > MAX_SITE_DRAFT_BYTES) {
        setDraftSizeWarning("This draft is over the 1 MB save limit. Reduce its content or remove unused media before saving.");
        throw new Error("The draft exceeds the 1 MB save limit. Your last saved version remains unchanged.");
      }
      setDraftSizeWarning(draftBytes >= SITE_DRAFT_WARNING_BYTES
        ? "Your draft is approaching the 1 MB save limit. Consider reducing large content or removing unused media."
        : "");
      const controller = new AbortController();
      saveTimeout = window.setTimeout(() => controller.abort(), 25_000);
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/draft", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedRevision: revisionRef.current, document: storageDocument }),
        signal: controller.signal,
      });
      const result = await response.json() as SaveResponse;
      if (response.status === 409) {
        const conflict = new Error(result.message ?? "This draft changed elsewhere. Reload the latest version before saving.");
        Object.assign(conflict, { status: 409, currentRevision: result.currentRevision }); throw conflict;
      }
      if (!response.ok || typeof result.revision !== "number") throw new Error(result.message ?? result.error ?? "The draft could not be saved. Please try again.");
      revisionRef.current = result.revision; lastSavedEditorDocument.current = serialized; setRevision(result.revision);
      return result;
    } finally {
      if (saveTimeout !== undefined) window.clearTimeout(saveTimeout);
      setSaving(false);
    }
  }, [siteId]);
  const onUploadImage = useCallback(async (file: Blob) => {
    const form = new FormData(); form.append("file", file, "website-image"); form.append("altText", "");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/assets", { method: "POST", body: form, signal: controller.signal });
      const result = await response.json() as { asset?: { id: string; signedUrl: string | null }; error?: string };
      if (!response.ok || !result.asset?.id) throw new Error(result.error ?? "The image could not be uploaded.");
      const previewUrl = "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(result.asset.id) + "/image";
      return { assetId: toEditorAssetReference(result.asset.id), publicUrl: previewUrl };
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") throw new Error("Image upload took too long. Your existing image is unchanged; please retry.");
      throw cause;
    } finally {
      window.clearTimeout(timeout);
    }
  }, [siteId]);
  const onPublish = useCallback(async (saved?: { revision?: number }) => {
    setSaving(true);
    try {
      const readinessResponse = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness", { cache: "no-store" });
      const readiness = await readinessResponse.json() as PublishReadiness & { error?: string };
      if (!readinessResponse.ok) throw new Error(readiness.error ?? "Publication readiness could not be checked.");
      if (!readiness.publicationEnabled) throw new Error("Publishing is not enabled for this website yet.");
      if (!readiness.canPublish) throw new Error(readiness.blockers?.join(" ") || "Resolve the publication checks before publishing.");
      const expectedDraftRevision = saved?.revision ?? revisionRef.current;
      const historyResponse = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=1", { cache: "no-store" });
      const history = await historyResponse.json() as { publications?: Array<{ source_draft_revision?: number }>; error?: string };
      if (historyResponse.ok && Array.isArray(history.publications) &&
          isDraftAlreadyPublished(readiness.currentPublicationVersion, history.publications[0], expectedDraftRevision)) {
        // A previous publish request may have committed even if its response was
        // lost. The current immutable snapshot already contains this exact draft.
        setPublicationRefreshKey((value) => value + 1);
        router.refresh();
        return;
      }
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publications", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedDraftRevision, expectedPublicationVersion: readiness.currentPublicationVersion }),
      });
      const result = await response.json() as { ok?: boolean; publication?: { publication_version?: number }; message?: string; error?: string };
      if (!response.ok || !result.ok || !result.publication?.publication_version) throw new Error(result.message ?? result.error ?? "The publication could not be created.");
      setPublicationRefreshKey((value) => value + 1); router.refresh();
    } finally { setSaving(false); }
  }, [siteId, router]);
  if (!template || !manifest) return <p role="alert">This website&apos;s Unified Studio template is unavailable.</p>;
  if (!recoveryReady || !Renderer) return <p role="status">Loading Unified Studio…</p>;
  return <div className="original-editor-workspace">
    {assetLoading ? <p className="bmw-editor-notice" role="status">Loading image library…</p> : null}
    {assetError ? <p className="bmw-editor-notice" role="status">{assetError} <button type="button" disabled={assetLoading} onClick={() => { setAssetError(""); setAssetLoading(true); setAssetReload((value) => value + 1); }}>Retry image loading</button></p> : null}
    {draftSizeWarning ? <p className="bmw-editor-notice" role="status">{draftSizeWarning}</p> : null}
    {deletionPending ? <p className="bmw-publication-blocker" role="status">Editing is paused while this website has a pending deletion request.</p> : null}
    <fieldset disabled={deletionPending} style={{ border: 0, margin: 0, minWidth: 0, padding: 0 }}>
      <EasyEditingTemplateEditor
        key={recoveryScope + ":" + manifest.packageId}
        manifest={manifest} Renderer={Renderer} templateName={template.manifest.name}
        initialDocument={editorInitialDocument} initialAssetUrls={assetUrls} membershipPlans={membershipPlans} gymManagerHref={"/dashboard/sites/" + encodeURIComponent(siteId) + "/gym"}
        assetUrlUpdates={assetUrls} onUploadImage={onUploadImage} onSave={onSave} onPublish={onPublish} onWorkflowModeChange={setShowPublicationControls}
        onExit={() => router.replace(returnTo)} onDirtyChange={setHasUnsavedChanges} onValidationChange={setDocumentValid}
        recoveryScope={recoveryScope} recoveryRevision={initialRevision}
        recoveredDocument={recoveredDocument} recoveryStatus={recoveryStatus}
      />
    </fieldset>
    {showPublicationControls ? <PublicationControls key={publicationRefreshKey} siteId={siteId} draftRevision={revision}
      hasUnsavedChanges={hasUnsavedChanges} saving={saving} documentValid={documentValid} disabled={deletionPending} /> : null}
  </div>;
}
