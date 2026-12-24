/* eslint @next/next/no-img-element: "off" -- dynamic user-upload and preview URLs require native img rendering. */
"use client";

import { useEffect, useRef, useState } from "react";
import { createLatestRequestGuard } from "./latest-request-guard";
import { getImageOptimizationProfile, MAX_IMAGE_INPUT_BYTES, optimizeImageFile } from "./image-optimization";

type MediaAsset = {
  id: string; mime_type: string; byte_size: number; alt_text: string;
  created_at: string; signedUrl: string | null;
};

type AssetListResponse = {
  assets?: MediaAsset[];
  nextOffset?: number | null;
  cleanupPending?: number;
  storageUsage?: {
    scope: "account" | "website";
    usedBytes: number;
    limitBytes: number;
    planTemplateId: string | null;
    planDurationDays: number | null;
  };
  error?: string;
};

type Props = {
  siteId?: string;
  label: string;
  assetId: string;
  previewUrl?: string;
  altText: string;
  onChange: (assetId: string, altText: string, signedUrl?: string | null) => void;
  protectedAssetIds?: readonly string[];
};

export function isMediaAssetProtected(assetId: string, protectedAssetIds: readonly string[] = []): boolean {
  return Boolean(assetId) && protectedAssetIds.includes(assetId);
}

export default function MediaPicker({ siteId, label, assetId, previewUrl, altText, onChange, protectedAssetIds = [] }: Props) {
  const [open, setOpen] = useState(false);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [storageUsage, setStorageUsage] = useState<AssetListResponse["storageUsage"]>();
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState("");
  const [deletingAssetId, setDeletingAssetId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const assetRequests = useRef(createLatestRequestGuard()).current;
  const uploadRequests = useRef(createLatestRequestGuard()).current;
  const uploadLock = useRef(false);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const closePicker = () => {
    if (uploading || uploadLock.current) return;
    assetRequests.invalidate();
    uploadRequests.invalidate();
    setLoading(false);
    setUploading(false);
    setUploadStage("");
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleDialogKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePicker();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = [...dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter((element) => element.getAttribute("aria-hidden") !== "true");
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !dialog.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };

  const loadAssets = async (reset = true) => {
    if (!siteId || (!reset && nextOffset === null)) return;
    const requestId = assetRequests.begin();
    const offset = reset ? 0 : nextOffset ?? 0;
    setLoading(true);
    setError("");
    try {
      if (reset) {
        try {
          const cleanupResponse = await fetch(
            "/api/sites/" + encodeURIComponent(siteId) + "/assets/cleanup",
            { method: "POST", cache: "no-store" },
          );
          if (!cleanupResponse.ok && assetRequests.isCurrent(requestId)) {
            setNotice("Earlier image cleanup could not be retried right now. Your library is still available.");
          }
        } catch {
          if (assetRequests.isCurrent(requestId)) {
            setNotice("Earlier image cleanup could not be retried right now. Your library is still available.");
          }
        }
      }
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/assets?offset=" + offset, { cache: "no-store" });
      const result = await response.json() as AssetListResponse;
      if (!assetRequests.isCurrent(requestId)) return;
      if (!response.ok || !Array.isArray(result.assets)) throw new Error(result.error ?? "The media library could not be loaded.");
      setAssets((current) => reset ? result.assets! : [...current, ...result.assets!]);
      setNextOffset(typeof result.nextOffset === "number" ? result.nextOffset : null);
      if (result.storageUsage) setStorageUsage(result.storageUsage);
      if (typeof result.cleanupPending === "number" && result.cleanupPending > 0) {
        setNotice((current) => [current, result.cleanupPending + " earlier image cleanup task(s) still need attention. The library will retry next time."].filter(Boolean).join(" "));
      }
    } catch (cause) {
      if (assetRequests.isCurrent(requestId)) setError(cause instanceof Error ? cause.message : "The media library could not be loaded.");
    } finally {
      if (assetRequests.isCurrent(requestId)) setLoading(false);
    }
  };

  const openPicker = () => {
    setNotice("");
    setOpen(true);
    void loadAssets();
  };

  const deleteAsset = async (asset: MediaAsset) => {
    if (!siteId || deletingAssetId) return;
    setDeletingAssetId(asset.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        "/api/sites/" + encodeURIComponent(siteId) + "/assets/" + encodeURIComponent(asset.id),
        { method: "DELETE" },
      );
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "The image could not be deleted.");
      setAssets((current) => current.filter((entry) => entry.id !== asset.id));
      if (asset.id === assetId) onChange("", altText, null);
      setNotice("Image deleted. Its storage space is now available.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The image could not be deleted.");
    } finally {
      setDeletingAssetId("");
    }
  };

  const upload = async (file?: File) => {
    if (!file || !siteId || uploadLock.current) return;
    uploadLock.current = true;
    const requestId = uploadRequests.begin();
    setUploading(true);
    setError("");
    setNotice("");
    try {
      if (file.size > MAX_IMAGE_INPUT_BYTES) throw new Error("Choose an image up to 20 MiB.");
      setUploadStage("Optimizing image…");
      const optimized = await optimizeImageFile(file, getImageOptimizationProfile(label));
      if (!uploadRequests.isCurrent(requestId)) return;
      setUploadStage("Uploading image…");
      const form = new FormData();
      form.set("file", optimized.file);
      form.set("altText", altText);
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/assets", { method: "POST", body: form });
      const result = await response.json() as { asset?: { id: string; altText: string; signedUrl: string | null }; error?: string };
      if (!uploadRequests.isCurrent(requestId)) return;
      if (!response.ok || !result.asset) throw new Error(result.error ?? "The image could not be uploaded.");
      onChange(result.asset.id, result.asset.altText, result.asset.signedUrl);
      const originalLabel = (file.size / 1024).toFixed(0) + " KB";
      const optimizedLabel = (optimized.file.size / 1024).toFixed(0) + " KB";
      setNotice(optimized.unchanged ? "Image saved successfully." : "Image optimized: " + originalLabel + " → " + optimizedLabel + ". Image saved successfully.");
      await loadAssets(true);
    } catch (cause) {
      if (uploadRequests.isCurrent(requestId)) setError(cause instanceof Error ? cause.message : "The image could not be uploaded.");
    } finally {
      uploadLock.current = false;
      if (uploadRequests.isCurrent(requestId)) {
        setUploading(false);
        setUploadStage("");
        if (inputRef.current) inputRef.current.value = "";
      }
    }
  };

  return <div className="bmw-media-field" role="group" aria-label={label}>
    <strong className="bmw-media-field-label">{label}</strong>
    <div className="bmw-media-field-preview">
      {assetId ? <><span className="bmw-media-field-id" title={assetId}>Selected image · {assetId.slice(0, 8)}</span>{previewUrl ? <img className="bmw-media-field-thumbnail" src={previewUrl} alt={altText || "Selected site image preview"} loading="lazy" /> : <span className="bmw-media-field-empty" role="status">Image preview loading…</span>}</> : <span className="bmw-media-field-empty">No image selected</span>}
      <button ref={triggerRef} type="button" className="bmw-media-open" aria-label={"Choose image for " + label} onClick={openPicker}>Choose image</button>
      {assetId ? <button type="button" className="bmw-media-remove" aria-label={"Remove selected image for " + label} onClick={() => onChange("", altText, null)}>Remove image</button> : null}
    </div>
    <label className="bmw-editor-field bmw-media-alt-field">
      <span>Image alt text</span>
      <input type="text" maxLength={500} value={altText} onChange={(event) => onChange(assetId, event.target.value)} />
    </label>
    {!siteId ? <small className="bmw-editor-field-help">Connect a saved website to browse and upload its private images.</small> : null}
    {open ? <div className="bmw-media-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !uploading) closePicker(); }}>
      <section ref={dialogRef} className="bmw-media-dialog" role="dialog" aria-modal="true" aria-labelledby="bmw-media-dialog-title" onKeyDown={handleDialogKeyDown}>
        <header className="bmw-media-dialog-header">
          <div><p className="bmw-editor-kicker">Site media</p><h3 id="bmw-media-dialog-title">{label}</h3></div>
          <button type="button" autoFocus disabled={uploading} onClick={closePicker} aria-label="Close media picker">Close</button>
        </header>
        {siteId ? <>
          <div className="bmw-media-upload-row">
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="Upload an image" disabled={uploading} onChange={(event) => void upload(event.target.files?.[0])} />
            <span>JPEG, PNG, WebP or AVIF · original photos up to 20 MiB</span>
          </div>
          {storageUsage ? <p className="bmw-media-storage-usage" role="status">
            {storageUsage.scope === "account" ? "Free account draft storage" : "Website storage"}:{" "}
            {(storageUsage.usedBytes / (1024 * 1024)).toFixed(1)} MB of {(storageUsage.limitBytes / (1024 * 1024)).toFixed(0)} MB used.
          </p> : null}
          {loading ? <p className="bmw-media-state" role="status">Loading your site&apos;s images…</p> : null}
          {error ? <p className="bmw-media-error" role="alert">{error}</p> : null}
          {notice ? <p className="bmw-media-state" role="status">{notice}</p> : null}
          {!loading && !error && assets.length === 0 ? <p className="bmw-media-state">No images yet. Upload an image to get started.</p> : null}
          <div className="bmw-media-grid" aria-label="Available site images">
            {assets.map((asset) => <article className={"bmw-media-card" + (asset.id === assetId ? " is-selected" : "")} key={asset.id}>
              {asset.signedUrl ? <img src={asset.signedUrl} alt={asset.alt_text || "Uploaded site image"} loading="lazy" /> : <div className="bmw-media-unavailable">Preview unavailable</div>}
              <div className="bmw-media-card-copy"><strong>{asset.alt_text || "Untitled image"}</strong><small>{Math.ceil(asset.byte_size / 1024)} KB</small></div>
              <div className="bmw-media-card-actions">
                <button type="button" disabled={Boolean(deletingAssetId) || uploading} onClick={() => { onChange(asset.id, asset.alt_text || altText, asset.signedUrl); closePicker(); }}> {asset.id === assetId ? "Selected" : "Select"} </button>
                <button
                  type="button"
                  aria-label={"Delete image " + (asset.alt_text || asset.id.slice(0, 8))}
                  disabled={Boolean(deletingAssetId) || uploading || isMediaAssetProtected(asset.id, protectedAssetIds)}
                  title={isMediaAssetProtected(asset.id, protectedAssetIds) ? "Remove this image from every editor field before deleting it." : undefined}
                  onClick={() => void deleteAsset(asset)}
                >
                  {deletingAssetId === asset.id ? "Deleting…" : isMediaAssetProtected(asset.id, protectedAssetIds) ? "In use" : "Delete"}
                </button>
              </div>
            </article>)}
          </div>
          {nextOffset !== null ? <button type="button" className="bmw-media-load-more" disabled={loading || uploading} onClick={() => void loadAssets(false)}>Load more images</button> : null}
          {uploading ? <p role="status" className="bmw-media-state">{uploadStage || "Preparing image…"}</p> : null}
        </> : <p className="bmw-media-state">This preview is not connected to a saved website, so its private media library is unavailable.</p>}
      </section>
    </div> : null}
  </div>;
}
