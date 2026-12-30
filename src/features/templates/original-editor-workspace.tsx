"use client";
import { designFor } from "@/features/templates/instant/model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ClassLinkStudio } from "./classlink/studio";
import { InstantStudio } from "./instant/studio";
import { educationId, readAcademy, starter } from "./classlink/model";
import { useRouter } from "next/navigation";
import EasyEditingTemplateEditor from "@/site-studio/editor/EasyEditingTemplateEditor.jsx";
import { bioTabStorage, readBioRecovery } from "@/site-studio/packages/bio-studio/draft-recovery.js";
import { validateSiteDocument } from "@/site-studio/schema/validate-site-document.js";
import PublicationControls, { isDraftAlreadyPublished, requestPublicationJson } from "./publication-controls";
import TemplatePreviewRenderer from "./template-renderers";
import { getTemplatePackage } from "./template-registry";
import type { SiteDocument } from "./template-types";
import { validateOriginalEditorDraft } from "./original-editor-validation";
import { mapSiteAssetReferences, toEditorAssetReference } from "./original-editor-asset-refs";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { MAX_SITE_DRAFT_BYTES, SITE_DRAFT_WARNING_BYTES, measureSiteDraftBytes } from "@/features/sites/draft-size";
type RecoveryStatus = "none" | "conflict" | "invalid" | "unavailable";
type GymPlanPreview = { id: string; name: string; duration_months: number; price_inr: number };
type GymPlanListResponse = { items?: GymPlanPreview[]; hasMore?: boolean; error?: string };
type SaveResponse = { revision?: number; updatedAt?: string; currentRevision?: number; message?: string; error?: string };
type PublishReadiness = { canPublish: boolean; publicationEnabled: boolean; currentPublicationVersion: number | null; blockers: string[] };
export interface OriginalEditorWorkspaceProps {
  starterName?: string; templateId: string; initialDocument: SiteDocument; siteId: string; initialRevision: number; deletionPending?: boolean; returnTo?: string; headerExtras?: ReactNode;
}
export default function OriginalEditorWorkspace({ starterName, templateId, initialDocument, siteId, initialRevision, deletionPending = false, returnTo = "/dashboard", headerExtras }: OriginalEditorWorkspaceProps) {
  const router = useRouter();
  const template = getTemplatePackage(templateId);
  const editorInitialDocument = useMemo(() => mapSiteAssetReferences(initialDocument, "editor"), [initialDocument]);
  // Pass the untouched package schema to the original Unified Studio editor.
  // The editor builds its own editing contract internally; adapting here as well
  // would apply the legacy adapter twice and can strip original editor metadata.
  const manifest = useMemo(() => template ? ({
    ...template.schema, packageId: template.manifest.id, name: template.manifest.name,
  }) : null, [template]);
  const validateForSave = useCallback((document: SiteDocument) =>
    template && manifest ? validateOriginalEditorDraft(document, manifest, template) :
      [{ path: "$manifest", message: "Template configuration is unavailable.", code: "storage_contract" }],
  [template, manifest]);
  // Only resolve assets referenced by the current draft. The editor's upload
  // endpoint refreshes each private image URL on demand; do not page through the
  // customer's entire media table during editor startup.
  const assetUrls = useMemo(() => Object.fromEntries(
    collectSiteAssetIds(initialDocument)
      .filter((assetId) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId))
      .map((assetId): [string, string] => [
        toEditorAssetReference(assetId),
        "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(assetId) + "/image",
      ]),
  ), [initialDocument, siteId]);
  const [membershipPlans, setMembershipPlans] = useState<GymPlanPreview[]>([]);
  const [membershipPlansReload, setMembershipPlansReload] = useState(0);
  const membershipPlanRefreshPending = useRef(false);
  const [membershipPlansStatus, setMembershipPlansStatus] = useState<"loading" | "loaded" | "unavailable">(() => templateId === "tpl_gym_membership_manager_v1" ? "loading" : "loaded");
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveredDocument, setRecoveredDocument] = useState<SiteDocument>();
  const [recoveryStatus, setRecoveryStatus] = useState<RecoveryStatus>("none");
  const [revision, setRevision] = useState(initialRevision);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [documentValid, setDocumentValid] = useState(() => validateForSave(editorInitialDocument).length === 0);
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
    const refreshPlans = () => {
      if (membershipPlanRefreshPending.current) return;
      membershipPlanRefreshPending.current = true;
      setMembershipPlansReload((value) => value + 1);
    };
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
      if (active) setMembershipPlansStatus("unavailable");
    }).finally(() => {
      membershipPlanRefreshPending.current = false;
      window.clearTimeout(timeout);
    });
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
      const expectedRevision = revisionRef.current;
      const verifyPersistedDraft = async () => {
        let lastReadError: unknown = null;
        let previousVersionStillPresent = false;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          if (attempt > 0) await new Promise(resolve => window.setTimeout(resolve, 500));
          const verifyController = new AbortController();
          const verifyTimeout = window.setTimeout(() => verifyController.abort(), 10_000);
          previousVersionStillPresent = false;
          try {
            const verifyResponse = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/draft", {
              cache: "no-store",
              signal: verifyController.signal,
            });
            const latest = await verifyResponse.json().catch(() => ({})) as {
              revision?: number; updatedAt?: string; document?: SiteDocument; error?: string;
            };
            if (!verifyResponse.ok || !Number.isSafeInteger(latest.revision) || !latest.document) {
              throw new Error(latest.error ?? "The latest saved website version could not be read.");
            }
            const latestEditorDocument = mapSiteAssetReferences(latest.document, "editor");
            if (JSON.stringify(latestEditorDocument) === serialized) {
              revisionRef.current = latest.revision!;
              lastSavedEditorDocument.current = serialized;
              setRevision(latest.revision!);
              return { revision: latest.revision!, updatedAt: latest.updatedAt };
            }
            if (latest.revision! > expectedRevision) {
              const conflict = new Error("A newer saved version exists and it does not match these edits. Review the latest version before saving again.");
              Object.assign(conflict, { status: 409, currentRevision: latest.revision });
              throw conflict;
            }
            previousVersionStillPresent = true;
            lastReadError = new Error("The server still shows the previous saved version.");
          } catch (cause) {
            if (cause && typeof cause === "object" && "status" in cause) throw cause;
            lastReadError = cause;
          } finally {
            window.clearTimeout(verifyTimeout);
          }
        }
        if (previousVersionStillPresent) {
          throw new Error("The save could not be confirmed. The server still shows the previous saved version. Keep this editor open and retry when your connection is stable.");
        }
        throw new Error("The save result is uncertain. Keep this editor open and check the latest saved version before retrying." + (lastReadError instanceof Error ? " " + lastReadError.message : ""));
      };
      const controller = new AbortController();
      saveTimeout = window.setTimeout(() => controller.abort(), 25_000);
      let response: Response;
      try {
        response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/draft", {
          method: "PUT", headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedRevision, document: storageDocument }),
          signal: controller.signal,
        });
      } catch (cause) {
        try {
          return await verifyPersistedDraft();
        } catch (verificationError) {
          if (verificationError && typeof verificationError === "object" && "status" in verificationError) throw verificationError;
          const reason = cause instanceof Error && cause.name === "AbortError" ? "The save request timed out." : "The connection was interrupted during save.";
          throw new Error(reason + " " + (verificationError instanceof Error ? verificationError.message : "The saved version could not be confirmed."));
        }
      }
      const result = await response.json().catch(() => ({})) as SaveResponse;
      if (response.status === 409) {
        const conflict = new Error(result.message ?? "This draft changed elsewhere. Reload the latest version before saving.");
        Object.assign(conflict, { status: 409, currentRevision: result.currentRevision }); throw conflict;
      }
      if (!response.ok || typeof result.revision !== "number") {
        if (response.status >= 500 || response.ok) return await verifyPersistedDraft();
        throw new Error(result.message ?? result.error ?? "The draft could not be saved. Please try again.");
      }
      revisionRef.current = result.revision; lastSavedEditorDocument.current = serialized; setRevision(result.revision);
      return result;
    } finally {
      if (saveTimeout !== undefined) window.clearTimeout(saveTimeout);
      setSaving(false);
    }
  }, [siteId]);
  const onUploadImage = useCallback(async (file: Blob, assetId = crypto.randomUUID(), altText = "") => {
    const form = new FormData(); form.append("file", file, "website-image"); form.append("altText", altText.trim().slice(0, 500)); form.append("assetId", assetId);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/assets", { method: "POST", body: form, signal: controller.signal });
      const result = await response.json().catch(() => ({})) as { asset?: { id: string; signedUrl: string | null }; error?: string };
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
      const { response: readinessResponse, data: readiness } = await requestPublicationJson<PublishReadiness & { error?: string }>(
        "/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness",
        { cache: "no-store" },
        15_000,
      );
      if (!readinessResponse.ok) throw new Error(readiness.error ?? "Publication readiness could not be checked.");
      if (!readiness.publicationEnabled) throw new Error("Publishing is not enabled for this website yet.");
      if (!readiness.canPublish) throw new Error(readiness.blockers?.join(" ") || "Resolve the publication checks before publishing.");
      const expectedDraftRevision = saved?.revision ?? revisionRef.current;
      const { response: historyResponse, data: history } = await requestPublicationJson<{
        publications?: Array<{ source_draft_revision?: number }>;
        error?: string;
      }>(
        "/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=1",
        { cache: "no-store" },
        15_000,
      );
      if (historyResponse.ok && Array.isArray(history.publications) &&
          isDraftAlreadyPublished(readiness.currentPublicationVersion, history.publications[0], expectedDraftRevision)) {
        // A previous publish request may have committed even if its response was
        // lost. The current immutable snapshot already contains this exact draft.
        setPublicationRefreshKey((value) => value + 1);
        router.refresh();
        return;
      }
      const { response, data: result } = await requestPublicationJson<{
        ok?: boolean;
        publication?: { publication_version?: number };
        message?: string;
        error?: string;
      }>(
        "/api/sites/" + encodeURIComponent(siteId) + "/publications",
        {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedDraftRevision, expectedPublicationVersion: readiness.currentPublicationVersion }),
        },
        25_000,
      );
      if (!response.ok || !result.ok || !result.publication?.publication_version) throw new Error(result.message ?? result.error ?? "The publication could not be created.");
      setPublicationRefreshKey((value) => value + 1); router.refresh();
    } finally { setSaving(false); }
  }, [siteId, router]);
  if (!template || !manifest) return <p role="alert">This website&apos;s Unified Studio template is unavailable.</p>;
  if (!recoveryReady || !Renderer) return <p role="status">Opening your website editor…</p>;
  return <div className="original-editor-workspace">
    {draftSizeWarning ? <p className="bmw-editor-notice" role="status">{draftSizeWarning}</p> : null}
    {deletionPending ? <p className="bmw-publication-blocker" role="status">Editing is paused while this website has a pending deletion request.</p> : null}
    <fieldset disabled={deletionPending} style={{ border: 0, margin: 0, minWidth: 0, padding: 0 }}>
      {designFor(templateId) ? <InstantStudio key={siteId} design={designFor(templateId)!} initial={editorInitialDocument} assets={assetUrls} save={onSave} upload={onUploadImage} exit={()=>router.replace(returnTo)} publication={<PublicationControls key={publicationRefreshKey} siteId={siteId} draftRevision={revision} hasUnsavedChanges={false} saving={saving} documentValid={true} disabled={deletionPending}/>}/> : templateId === educationId && (starterName || readAcademy(editorInitialDocument)) ? (
        <ClassLinkStudio key={siteId} siteId={siteId}
          initial={starterName ? starter(editorInitialDocument, starterName) : editorInitialDocument}
          seed={!!starterName} disabled={deletionPending}
          assets={assetUrls} save={onSave} upload={onUploadImage} exit={() => router.replace(returnTo)}
          publication={<PublicationControls key={publicationRefreshKey} siteId={siteId} draftRevision={revision}
            hasUnsavedChanges={false} saving={saving} documentValid={true} disabled={deletionPending} />} />
      ) : <EasyEditingTemplateEditor
        key={recoveryScope + ":" + manifest.packageId}
        manifest={manifest} Renderer={Renderer} templateName={template.manifest.name}
        headerExtras={headerExtras}
        statusPanel={showPublicationControls ? <PublicationControls key={publicationRefreshKey} siteId={siteId} draftRevision={revision}
          hasUnsavedChanges={hasUnsavedChanges} saving={saving} documentValid={documentValid} disabled={deletionPending} /> : null}
        initialDocument={editorInitialDocument} initialAssetUrls={assetUrls} membershipPlans={membershipPlans} gymManagerHref={"/dashboard/sites/" + encodeURIComponent(siteId) + "/gym"}
        assetUrlUpdates={assetUrls} onUploadImage={onUploadImage} onSave={onSave} onPublish={onPublish} onWorkflowModeChange={setShowPublicationControls}
        onExit={() => router.replace(returnTo)} exitLabel={returnTo.endsWith("/gym") ? "Back to Gym Manager" : returnTo === "/dashboard" || returnTo.startsWith("/dashboard/sites") ? "Back to My Sites" : returnTo.startsWith("/templates") ? "Back to Template Gallery" : returnTo.startsWith("/dashboard/billing") ? "Back to Billing" : returnTo.startsWith("/dashboard/enquiries") ? "Back to Enquiries" : "Back to previous page"} onDirtyChange={setHasUnsavedChanges} onValidationChange={setDocumentValid} validateForSave={validateForSave}
        recoveryScope={recoveryScope} recoveryRevision={initialRevision}
        recoveredDocument={recoveredDocument} recoveryStatus={recoveryStatus}
      />}
    </fieldset>
  </div>;
}
