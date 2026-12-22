"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Readiness = {
  canPublish: boolean;
  status?: "draft" | "published";
  publicationEnabled: boolean;
  publishingEntitled: boolean;
  complimentaryPublishing: boolean;
  currentPublicationVersion: number | null;
  blockers: string[];
};

type Publication = {
  publication_version: number;
  source_draft_revision: number;
  template_id: string;
  template_version: string;
  content_schema_version: number;
  snapshot_checksum: string;
  action: "publish" | "rollback";
  based_on_publication_version: number | null;
  created_at: string;
};

export function isDraftAlreadyPublished(
  currentVersion: number | null,
  latestPublication: { publication_version?: number; source_draft_revision?: number } | undefined,
  draftRevision: number,
) {
  return currentVersion !== null &&
    latestPublication?.publication_version === currentVersion &&
    latestPublication?.source_draft_revision === draftRevision;
}

export function getPublicationOfferLabel(complimentaryPublishing: boolean | undefined) {
  return complimentaryPublishing ? "Publish now · 100% OFF (₹0)" : "Publish now";
}

export function getPublicationBlockers(blockers: string[], complimentaryPublishing: boolean | undefined) {
  if (!complimentaryPublishing) return blockers;
  // A permanent complimentary override and an expired-period warning cannot
  // both be true. Suppress stale entitlement copy while preserving real
  // blockers such as missing media or unavailable publication contracts.
  return blockers.filter((blocker) =>
    !/complimentary.{0,40}(?:ended|expired)|publishing access.{0,40}(?:expired|renew)|renew publishing access/i.test(blocker),
  );
}

export function isPublicationRestoreDisabled(working: boolean, publishingEntitled: boolean | undefined) {
  return working || publishingEntitled !== true;
}

export function getPublicationPresentation(currentVersion: number | null, publishingEntitled: boolean | undefined) {
  if (currentVersion === null || !Number.isSafeInteger(currentVersion) || currentVersion < 1) {
    return { status: "Not published", publicUrlAvailable: false };
  }
  return {
    status: publishingEntitled ? "Live · v" + currentVersion : "Offline · v" + currentVersion,
    publicUrlAvailable: publishingEntitled === true,
  };
}

export function getPublicSitePath(siteId: string, currentVersion: number | null, publishingEntitled: boolean | undefined) {
  return getPublicationPresentation(currentVersion, publishingEntitled).publicUrlAvailable
    ? "/s/" + encodeURIComponent(siteId)
    : null;
}

type Props = {
  siteId: string;
  draftRevision: number;
  hasUnsavedChanges: boolean;
  saving: boolean;
  documentValid: boolean;
  disabled?: boolean;
};

export default function PublicationControls({
  siteId,
  draftRevision,
  hasUnsavedChanges,
  saving,
  documentValid,
  disabled = false,
}: Props) {
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [nextBeforeVersion, setNextBeforeVersion] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [currentVersion, setCurrentVersion] = useState<number | null>(null);
  const [rollbackTarget, setRollbackTarget] = useState<number | null>(null);
  const refreshSequence = useRef(0);

  const refresh = useCallback(async (signal?: AbortSignal): Promise<boolean> => {
    const sequence = ++refreshSequence.current;
    const isCurrent = () => !signal?.aborted && sequence === refreshSequence.current;
    const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness", {
      cache: "no-store",
      signal,
    });
    const result = await response.json() as Readiness & { error?: string };
    if (!isCurrent()) return false;
    if (!response.ok) throw new Error(result.error ?? "Publication readiness could not be checked.");
    setReadiness(result);
    setCurrentVersion(result.currentPublicationVersion);
    if (!result.publicationEnabled) {
      setPublications([]);
      setNextBeforeVersion(null);
      return true;
    }
    const historyResponse = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=25", {
      cache: "no-store",
      signal,
    });
    const historyResult = await historyResponse.json() as { publications?: Publication[]; nextBeforeVersion?: number | null; error?: string };
    if (!isCurrent()) return false;
    if (!historyResponse.ok || !Array.isArray(historyResult.publications)) {
      throw new Error(historyResult.error ?? "Publication history could not be loaded.");
    }
    setPublications(historyResult.publications);
    setNextBeforeVersion(historyResult.nextBeforeVersion ?? null);
    return true;
  }, [siteId]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => refresh(controller.signal))
      .then((refreshed) => {
        if (refreshed && !controller.signal.aborted) setLoading(false);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Publication status is unavailable.");
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [siteId, draftRevision, refresh]);

  const refreshStatus = async () => {
    setLoading(true);
    setError("");
    try {
      const refreshed = await refresh();
      if (refreshed) setLoading(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Publication status could not be refreshed.");
      setLoading(false);
    }
  };

  const loadOlder = async () => {
    if (nextBeforeVersion === null || loadingOlder || working) return;
    setLoadingOlder(true);
    try {
      const response = await fetch(
        "/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=25&beforeVersion=" + encodeURIComponent(String(nextBeforeVersion)),
        { cache: "no-store" },
      );
      const result = await response.json() as {
        publications?: Publication[];
        nextBeforeVersion?: number | null;
        error?: string;
      };
      if (!response.ok || !Array.isArray(result.publications)) {
        throw new Error(result.error ?? "Older publication versions could not be loaded.");
      }
      const olderPublications = result.publications;
      setPublications((current) => {
        const knownVersions = new Set(current.map((item) => item.publication_version));
        return [...current, ...olderPublications.filter((item) => !knownVersions.has(item.publication_version))];
      });
      setNextBeforeVersion(result.nextBeforeVersion ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Older publication versions could not be loaded.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const publish = async () => {
    if (disabled || !readiness?.canPublish || hasUnsavedChanges || saving || !documentValid || working) return;
    if (isDraftAlreadyPublished(currentVersion, publications[0], draftRevision)) {
      setMessage("This draft is already included in published version " + currentVersion + ".");
      return;
    }
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedDraftRevision: draftRevision,
          expectedPublicationVersion: currentVersion,
        }),
      });
      const result = await response.json() as {
        ok?: boolean;
        publicUrl?: string;
        publication?: { publication_version?: number };
        message?: string;
        error?: string;
      };
      if (!response.ok || !result.ok || !result.publication?.publication_version) {
        throw new Error(result.message ?? result.error ?? "The publication could not be created.");
      }
      setCurrentVersion(result.publication.publication_version);
      setMessage("Published version " + result.publication.publication_version + ".");
      try { await refresh(); } catch {
        setError("The website was published, but its version history could not be refreshed. Use Refresh status to check the latest status.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The publication could not be created.");
    } finally {
      setWorking(false);
    }
  };

  const rollback = async (targetVersion: number) => {
    if (disabled || currentVersion === null || targetVersion === currentVersion || working) return;
    setRollbackTarget(targetVersion);
  };

  const confirmRollback = async () => {
    const targetVersion = rollbackTarget;
    if (targetVersion === null || disabled || currentVersion === null || targetVersion === currentVersion || working) return;
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        "/api/sites/" + encodeURIComponent(siteId) + "/publications/" + targetVersion + "/rollback",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedPublicationVersion: currentVersion }),
        },
      );
      const result = await response.json() as {
        ok?: boolean;
        publication?: { publication_version?: number };
        message?: string;
        error?: string;
      };
      if (!response.ok || !result.ok || !result.publication?.publication_version) {
        throw new Error(result.message ?? result.error ?? "The rollback could not be created.");
      }
      setCurrentVersion(result.publication.publication_version);
      setMessage("Restored version " + targetVersion + " as new version " + result.publication.publication_version + ".");
      try { await refresh(); } catch {
        setError("The restore succeeded, but version history could not be refreshed. Use Refresh status to check the latest status.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The rollback could not be created.");
    } finally {
      setWorking(false);
      setRollbackTarget(null);
    }
  };

  const presentation = getPublicationPresentation(currentVersion, readiness?.publishingEntitled);
  const publicUrl = getPublicSitePath(siteId, currentVersion, readiness?.publishingEntitled);

  const copyPublicLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(new URL(publicUrl, window.location.origin).toString());
      setLinkCopied(true);
      setError("");
      setMessage("Public website link copied.");
    } catch {
      setLinkCopied(false);
      setError("Could not copy the link automatically. Open the public website and copy its address from your browser.");
    }
  };

  return (
    <section id="bmw-publication-controls" className="bmw-publication-panel" aria-label="Website publishing">
      <div className="bmw-publication-heading">
        <div>
          <p className="bmw-editor-kicker">PUBLISHING</p>
          <h2>Website publishing</h2>
          <p>Make your saved website available to visitors. Earlier versions can be restored without deleting history.</p>
        </div>
        <span className="bmw-publication-version">{presentation.status}</span>
      </div>
      {disabled ? <p className="bmw-publication-blocker">Publishing and version restoration are paused until the deletion request is cancelled.</p> : null}
      {loading ? <p role="status">Checking publication readiness…</p> : null}
      {error ? <p className="bmw-publication-error" role="alert">{error}</p> : null}
      {readiness && !readiness.publicationEnabled ? (
        <p className="bmw-publication-blocker">Publishing is temporarily unavailable. Your saved website and draft have not been changed.</p>
      ) : null}
      {readiness?.complimentaryPublishing ? <div className="bmw-publication-success" role="status"><strong>100% OFF — Publishing is completely free.</strong><span>Publishing fee: ₹0 · No payment required for this access.</span></div> : null}
      {readiness ? getPublicationBlockers(readiness.blockers, readiness.complimentaryPublishing).map((blocker) => <p className="bmw-publication-blocker" key={blocker}>{blocker}</p>) : null}
      {readiness?.status === "published" && !readiness.publishingEntitled ? <p className="bmw-publication-blocker">This website has a saved publication, but visitors cannot open it until publishing access is renewed.</p> : null}
      {hasUnsavedChanges ? <p className="bmw-publication-blocker">Save your draft before publishing. Unsaved editor changes are never published.</p> : null}
      {!documentValid ? <p className="bmw-publication-blocker">Fix document validation issues before publishing.</p> : null}
      <div className="bmw-publication-actions">
        <button type="button" onClick={() => void refreshStatus()} disabled={loading || working}>Check status</button>
        <button type="button" onClick={publish} disabled={disabled || loading || working || !readiness?.canPublish || hasUnsavedChanges || saving || !documentValid}>
          {working ? "Working…" : getPublicationOfferLabel(readiness?.complimentaryPublishing)}
        </button>
        {readiness?.publicationEnabled && !readiness.publishingEntitled && !disabled ? (hasUnsavedChanges || saving ? <button type="button" disabled>Save your draft before choosing a plan</button> : <Link href={"/dashboard/billing?site=" + encodeURIComponent(siteId) + "&returnTo=" + encodeURIComponent("/dashboard/sites/" + siteId + "/edit")}>Choose publishing plan</Link>) : null}
        {publicUrl ? (
          <>
            <button type="button" onClick={() => void copyPublicLink()} disabled={working}>
              {linkCopied ? "Link copied" : "Copy public link"}
            </button>
            <a href={publicUrl} target="_blank" rel="noreferrer">Open public website ↗</a>
          </>
        ) : null}
      </div>
      {message ? <p className="bmw-publication-success" role="status">{message}</p> : null}
      {rollbackTarget !== null ? <div className="ss-exit-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !working) setRollbackTarget(null); }}>
        <section className="ss-exit-dialog" role="dialog" aria-modal="true" tabIndex={-1} autoFocus aria-labelledby="bmw-rollback-title" aria-describedby="bmw-rollback-description" onKeyDown={(event) => { if (event.key === "Escape" && !working) setRollbackTarget(null); }}>
          <p className="ss-exit-dialog-kicker">PUBLICATION HISTORY</p>
          <h2 id="bmw-rollback-title">Restore version {rollbackTarget}?</h2>
          <p id="bmw-rollback-description">This creates a new publication version from the selected snapshot. Existing publication history is preserved.</p>
          <div className="ss-exit-dialog-actions">
            <button type="button" disabled={working} onClick={() => setRollbackTarget(null)}>Cancel</button>
            <button type="button" className="ss-exit-dialog-primary" disabled={working} onClick={() => void confirmRollback()}>{working ? "Restoring…" : "Restore version"}</button>
          </div>
        </section>
      </div> : null}
      {readiness?.publicationEnabled ? (
        <details className="bmw-publication-history">
          <summary>Manage publication versions</summary>
          <PublicationHistory
            publications={publications}
            currentVersion={currentVersion}
            working={working}
            restoreDisabled={disabled || readiness?.publishingEntitled !== true}
            onRollback={(version) => void rollback(version)}
            nextBeforeVersion={nextBeforeVersion}
            loadingOlder={loadingOlder}
            onLoadOlder={loadOlder}
          />
        </details>
      ) : null}
    </section>
  );
}

export function PublicationHistory({
  publications,
  currentVersion,
  working,
  onRollback,
  nextBeforeVersion = null,
  loadingOlder = false,
  onLoadOlder,
  restoreDisabled = false,
}: {
  publications: Publication[];
  currentVersion: number | null;
  working: boolean;
  onRollback: (version: number) => void;
  nextBeforeVersion?: number | null;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  restoreDisabled?: boolean;
}) {
  if (!publications.length) return <p>No publication versions yet.</p>;
  return (
    <>
      <ol>
        {publications.map((publication) => (
          <li key={publication.publication_version}>
            <div>
              <strong>Version {publication.publication_version}</strong>
              <span>{publication.action === "rollback" ? "Rollback" : "Published"} · draft revision {publication.source_draft_revision}</span>
              <time dateTime={publication.created_at}>{new Date(publication.created_at).toLocaleString()}</time>
            </div>
            {publication.publication_version === currentVersion ? <span className="bmw-publication-current">Current</span> : (
              <button type="button" disabled={working || restoreDisabled} onClick={() => onRollback(publication.publication_version)}>Restore this version</button>
            )}
          </li>
        ))}
      </ol>
      {nextBeforeVersion !== null && onLoadOlder ? (
        <button type="button" disabled={working || loadingOlder} onClick={onLoadOlder}>
          {loadingOlder ? "Loading older versions…" : "Load older versions"}
        </button>
      ) : null}
    </>
  );
}
