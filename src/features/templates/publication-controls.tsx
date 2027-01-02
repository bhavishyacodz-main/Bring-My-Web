"use client";

import Link from "next/link";
import { SiteLinkEditor } from "@/features/sites/site-link-editor";
import { formatIndiaDateTime } from "@/lib/format-india-date";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
/** Bound the complete request, including response-body parsing. */
export async function requestPublicationJson<T>(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 15_000) {
  const controller = new AbortController();
  const externalSignal = init.signal;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const abortFromCaller = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) abortFromCaller();
  else externalSignal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    const data = await response.json() as T;
    return { response, data };
  } catch (cause) {
    // The deadline covers both fetch() and response.json(). Check it before
    // classifying a body-read AbortError or SyntaxError.
    if (timedOut) {
      throw new Error("The publishing request timed out. Check publication status before retrying.");
    }
    if (cause instanceof SyntaxError) {
      throw new Error("The publishing service returned an invalid response. Check publication status before retrying.");
    }
    throw cause;
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener("abort", abortFromCaller);
  }
}


type PublicationBlockerCode = "MEDIA_REFERENCES_INVALID" | "PUBLICATION_SCHEMA_UNAVAILABLE" | "PUBLISHING_ENTITLEMENT_REQUIRED";

type Readiness = {
  canPublish: boolean;
  status?: "draft" | "published";
  publicationEnabled: boolean;
  publishingEntitled: boolean;
  complimentaryPublishing: boolean;
  trialEligible?: boolean;
  trialUsed?: boolean;
  trialStartedAt?: string | null;
  trialExpiresAt?: string | null;
  entitlementSource?: string | null;
  currentPublicationVersion: number | null;
  publicSlug?: string | null;
  publicSiteAvailable?: boolean;
  blockers: string[];
  blockerCodes: PublicationBlockerCode[];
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

export function trialPlanLabel(status: Pick<Readiness, "publicationEnabled" | "publishingEntitled" | "complimentaryPublishing" | "trialEligible" | "entitlementSource" | "canPublish"> | null) {
  if (!status?.publicationEnabled || !status.canPublish || status.complimentaryPublishing) return null;
  if (status.publishingEntitled) return status.entitlementSource === "trial" ? "Upgrade to a paid plan" : null;
  return status.trialEligible ? "Choose a paid plan" : null;
}

export function getPublicationOfferLabel(complimentaryPublishing: boolean | undefined, hasPublishedVersion = false, trialEligible = false) {
  if (hasPublishedVersion) return "Publish changes";
  if (trialEligible) return "Start 24-hour free trial";
  return complimentaryPublishing ? "Publish website · Free" : "Publish website";
}

export function getPublicationBlockers(
  blockers: string[],
  complimentaryPublishing: boolean | undefined,
  blockerCodes: PublicationBlockerCode[] = [],
) {
  if (!complimentaryPublishing) return blockers;
  // Only suppress the explicit entitlement blocker. Customer-facing wording
  // is presentation, never the source of business-rule classification.
  return blockers.filter((_, index) => blockerCodes[index] !== "PUBLISHING_ENTITLEMENT_REQUIRED");
}

export function isPublicationRestoreDisabled(working: boolean, publishingEntitled: boolean | undefined) {
  return working || publishingEntitled !== true;
}

export function getPublicationPresentation(
  currentVersion: number | null,
  publishingEntitled: boolean | undefined,
  publicationEnabled = true,
  publicSiteAvailable = true,
) {
  if (currentVersion === null || !Number.isSafeInteger(currentVersion) || currentVersion < 1) {
    return { status: publicationEnabled ? "Draft" : "Status unavailable", publicUrlAvailable: false };
  }
  if (!publicationEnabled) {
    return { status: "Status unavailable", publicUrlAvailable: false };
  }
  return {
    status: publishingEntitled === true && publicSiteAvailable ? "Live" : "Offline",
    publicUrlAvailable: publishingEntitled === true && publicSiteAvailable,
  };
}

export function getPublicSitePath(
  siteId: string,
  currentVersion: number | null,
  publishingEntitled: boolean | undefined,
  publicationEnabled = true,
  publicSlug?: string | null,
  publicSiteAvailable = true,
) {
  const canonical = typeof publicSlug === "string" && publicSlug.length <= 160 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(publicSlug) ? publicSlug : siteId;
  return getPublicationPresentation(currentVersion, publishingEntitled, publicationEnabled, publicSiteAvailable).publicUrlAvailable
    ? "/s/" + encodeURIComponent(canonical)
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
  const [latestPublication, setLatestPublication] = useState<Publication>();
  const [nextBeforeVersion, setNextBeforeVersion] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [addressPending,setAddressPending] = useState(false);
  const [publishFailedRevision, setPublishFailedRevision] = useState<number | null>(null);
  const publishFailed = publishFailedRevision === draftRevision && !hasUnsavedChanges;
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const publicOrigin = useSyncExternalStore(() => () => undefined, () => window.location.origin, () => "");
  const [currentVersion, setCurrentVersion] = useState<number | null>(null);
  const [rollbackTarget, setRollbackTarget] = useState<number | null>(null);
  const [confirmTrialActivation, setConfirmTrialActivation] = useState(false);
  const refreshSequence = useRef(0);
  const historySequence = useRef(0);
  const expiryRefreshKey = useRef("");


  const refresh = useCallback(async (signal?: AbortSignal): Promise<Readiness | null> => {
    const sequence = ++refreshSequence.current;
    const isCurrent = () => !signal?.aborted && sequence === refreshSequence.current;
    const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness", {
      cache: "no-store",
      signal,
    });
    const result = await response.json() as Readiness & { error?: string };
    if (!isCurrent()) return null;
    if (!response.ok) throw new Error(result.error ?? "Publication readiness could not be checked.");
    setReadiness(result);
    setCurrentVersion(result.currentPublicationVersion);
    // Publication readiness is essential; the latest history row is optional.
    // Load it independently so a slow history endpoint cannot leave readiness
    // stuck in a loading state.
    setLatestPublication(undefined);
    void fetch("/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=1", {
      cache: "no-store",
      signal,
    }).then(async (latestResponse) => {
      const latestResult = await latestResponse.json() as { publications?: Publication[] };
      if (isCurrent()) {
        setLatestPublication(latestResponse.ok && Array.isArray(latestResult.publications)
          ? latestResult.publications[0]
          : undefined);
      }
    }).catch(() => {
      if (isCurrent()) setLatestPublication(undefined);
    });
    if (!result.publicationEnabled) {
      setPublications([]);
      setNextBeforeVersion(null);
      setHistoryError("");
    }
    return result;
  }, [siteId]);

  const refreshHistory = useCallback(async (signal?: AbortSignal): Promise<boolean> => {
    const sequence = ++historySequence.current;
    const isCurrent = () => !signal?.aborted && sequence === historySequence.current;
    const historyResponse = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=25", {
      cache: "no-store",
      signal,
    });
    const historyResult = await historyResponse.json() as {
      publications?: Publication[];
      nextBeforeVersion?: number | null;
      error?: string;
    };
    if (!isCurrent()) return false;
    if (!historyResponse.ok || !Array.isArray(historyResult.publications)) {
      throw new Error(historyResult.error ?? "Publication history could not be loaded.");
    }
    setPublications(historyResult.publications);
    setLatestPublication(historyResult.publications[0]);
    setNextBeforeVersion(historyResult.nextBeforeVersion ?? null);
    setHistoryError("");
    return true;
  }, [siteId]);

  useEffect(() => {
    const controller = new AbortController();
    let timedOut = false;
    const deadline = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      timedOut = true;
      controller.abort();
      setReadiness(null);
      setCurrentVersion(null);
      setPublications([]);
      setLatestPublication(undefined);
      setNextBeforeVersion(null);
      setError("Publication status took too long to load. Refresh status to retry.");
      setLoading(false);
    }, 15_250);
    const timeout = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      setLoading(true);
      setError("");
      Promise.resolve().then(() => refresh(controller.signal))
        .then((refreshed) => {
          window.clearTimeout(deadline);
          if (refreshed && !controller.signal.aborted) setLoading(false);
        })
        .catch((cause: unknown) => {
          window.clearTimeout(deadline);
          if (!controller.signal.aborted && !timedOut) {
            setReadiness(null);
            setCurrentVersion(null);
            setPublications([]);
            setLatestPublication(undefined);
            setNextBeforeVersion(null);
            setError(cause instanceof Error ? cause.message : "Publication status is unavailable.");
            setLoading(false);
          }
        });
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      window.clearTimeout(deadline);
      controller.abort();
    };
  }, [siteId, draftRevision, refresh]);

  useEffect(() => {
    if (!linkCopied) return undefined;
    const timeout = window.setTimeout(() => setLinkCopied(false), 2500);
    return () => window.clearTimeout(timeout);
  }, [linkCopied]);

  useEffect(() => {
    if (!historyOpen || !readiness?.publicationEnabled) return undefined;
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return false;
      setHistoryLoading(true);
      return refreshHistory(controller.signal);
    })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setHistoryError(cause instanceof Error ? cause.message : "Publication history could not be loaded.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [historyOpen, readiness?.publicationEnabled, refreshHistory]);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    const controller = new AbortController();
    let timedOut = false;
    const deadline = window.setTimeout(() => { timedOut = true; controller.abort(); }, 15_000);
    try {
      const refreshed = await refresh(controller.signal);
      if (timedOut) throw new Error("Publication status took too long to refresh. Please retry.");
      if (refreshed && publishFailedRevision === draftRevision) {
        setPublishFailedRevision(null);
        setMessage(refreshed.entitlementSource === "trial"
          ? "Your free trial is active. No further activation is needed."
          : refreshed.trialEligible
            ? "Your trial is still available. You can safely try activation again."
            : "Your latest publishing status has been checked.");
      }
      if (refreshed && historyOpen && refreshed.publicationEnabled) {
        setHistoryLoading(true);
        try { await refreshHistory(controller.signal); } catch (cause) {
          if (!controller.signal.aborted) setHistoryError(cause instanceof Error ? cause.message : "Publication history could not be refreshed.");
        } finally {
          if (!controller.signal.aborted) setHistoryLoading(false);
        }
      }
    } catch (cause) {
      setReadiness(null);
      setCurrentVersion(null);
      setPublications([]);
      setLatestPublication(undefined);
      setNextBeforeVersion(null);
      setError(cause instanceof Error ? cause.message : "Publication status could not be refreshed.");
    } finally {
      window.clearTimeout(deadline);
      setLoading(false);
    }
  }, [refresh, refreshHistory, historyOpen, publishFailedRevision, draftRevision]);

  useEffect(() => {
    const refreshOnReturn = () => { void refreshStatus(); };
    window.addEventListener("focus", refreshOnReturn);
    window.addEventListener("online", refreshOnReturn);
    let expiryTimer: number | undefined;
    if (readiness?.entitlementSource === "trial" && readiness.trialExpiresAt) {
      const expiry = Date.parse(readiness.trialExpiresAt);
      const expiryKey = siteId + ":" + readiness.trialExpiresAt;
      if (Number.isFinite(expiry) && expiry > Date.now() && expiryRefreshKey.current !== expiryKey) {
        expiryRefreshKey.current = expiryKey;
        expiryTimer = window.setTimeout(refreshOnReturn, expiry - Date.now() + 1_000);
      }
    }
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      window.removeEventListener("online", refreshOnReturn);
      if (expiryTimer !== undefined) window.clearTimeout(expiryTimer);
    };
  }, [siteId, readiness?.entitlementSource, readiness?.trialExpiresAt, refreshStatus]);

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
      setHistoryError(cause instanceof Error ? cause.message : "Older publication versions could not be loaded.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const publish = async () => {
    if (disabled || addressPending || !readiness?.canPublish || hasUnsavedChanges || saving || !documentValid || working) return;
    if (isDraftAlreadyPublished(currentVersion, latestPublication, draftRevision)) {
      setMessage(readiness?.publicSiteAvailable === false ? "Your latest changes are published, but the public website is unavailable. Refresh status before sharing." : "Your latest saved changes are already live.");
      return;
    }
    setWorking(true);
    setPublishFailedRevision(null);
    setError("");
    setMessage("");
    try {
      // Recheck the exact current state before issuing a write. If history is
      // unavailable, do not risk duplicating a publish whose response was lost.
      const { response: latestReadinessResponse, data: latestReadiness } = await requestPublicationJson<Readiness & { error?: string }>(
        "/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness",
        { cache: "no-store" },
        15_000,
      );
      if (!latestReadinessResponse.ok || !latestReadiness.publicationEnabled || !latestReadiness.canPublish) {
        throw new Error(latestReadiness.error ?? latestReadiness.blockers?.join(" ") ?? "Publishing is not currently available. Refresh status before trying again.");
      }
      const { response: latestHistoryResponse, data: latestHistory } = await requestPublicationJson<{
        publications?: Publication[];
        error?: string;
      }>(
        "/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=1",
        { cache: "no-store" },
        15_000,
      );
      if (!latestHistoryResponse.ok || !Array.isArray(latestHistory.publications)) {
        throw new Error(latestHistory.error ?? "Publication history could not be verified. No new publish request was sent.");
      }
      const latestPublicationRow = latestHistory.publications[0];
      setReadiness(latestReadiness);
      setCurrentVersion(latestReadiness.currentPublicationVersion);
      setLatestPublication(latestPublicationRow);
      if (isDraftAlreadyPublished(latestReadiness.currentPublicationVersion, latestPublicationRow, draftRevision)) {
        setPublishFailedRevision(null);
        setMessage(latestReadiness.publicSiteAvailable === false ? "Your latest changes are published, but the public website is unavailable. Refresh status before sharing." : "Your latest saved changes are already live.");
        return;
      }
      const { response, data: result } = await requestPublicationJson<{
        ok?: boolean;
        publicUrl?: string;
        publication?: { publication_version?: number; source_draft_revision?: number };
        message?: string;
        error?: string;
      }>("/api/sites/" + encodeURIComponent(siteId) + "/publications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedDraftRevision: draftRevision,
          expectedPublicationVersion: latestReadiness.currentPublicationVersion,
        }),
      }, 25_000);
      if (!response.ok || !result.ok || !result.publication?.publication_version) {
        throw new Error(result.message ?? result.error ?? "The publication could not be created.");
      }
      setCurrentVersion(result.publication.publication_version);
      setLatestPublication(undefined);
      setPublishFailedRevision(null);
      setMessage("Your website publication was saved. Checking public availability…");
      try {
        const updated = await refresh();
        setMessage(updated?.publishingEntitled && updated.publicSiteAvailable !== false
          ? "Your website is live!"
          : "Your website was published, but public availability is not confirmed. Refresh status before sharing.");
      } catch {
        setReadiness(null);
        setCurrentVersion(null);
        setPublications([]);
        setLatestPublication(undefined);
        setNextBeforeVersion(null);
        setMessage("Your website publication was saved.");
        setError("Your website was published, but its latest status could not be refreshed. Check status to verify it.");
      }
      if (historyOpen) {
        try { await refreshHistory(); } catch (cause) {
          setHistoryError(cause instanceof Error ? cause.message : "Publication history could not be refreshed.");
        }
      }
    } catch (cause) {
      // A request can fail after the server has committed the immutable
      // snapshot. Confirm the exact draft revision from authoritative history
      // before presenting a failure or allowing the customer to retry.
      let confirmed = false;
      try {
        const { response: statusResponse, data: latestStatus } = await requestPublicationJson<Readiness & { error?: string }>(
          "/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness",
          { cache: "no-store" },
          10_000,
        );
        const { response: historyResponse, data: latestHistory } = await requestPublicationJson<{
          publications?: Publication[];
          error?: string;
        }>(
          "/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=1",
          { cache: "no-store" },
          10_000,
        );
        const latest = latestHistory.publications?.[0];
        if (statusResponse.ok && historyResponse.ok && Array.isArray(latestHistory.publications) &&
            isDraftAlreadyPublished(latestStatus.currentPublicationVersion, latest, draftRevision)) {
          setReadiness(latestStatus);
          setCurrentVersion(latestStatus.currentPublicationVersion);
          setLatestPublication(latest);
          setPublishFailedRevision(null);
          setMessage(latestStatus.publishingEntitled && latestStatus.publicSiteAvailable !== false ? "Your website is live. Publication history confirmed the saved version after the response was interrupted." : "Publication history confirmed your saved version. Public availability is not confirmed; refresh status before sharing.");
          confirmed = true;
        }
      } catch {
        // Preserve the original error when the confirmation check is itself unavailable.
      }
      if (!confirmed) {
        setPublishFailedRevision(draftRevision);
        setError(cause instanceof Error ? cause.message : "The publication could not be created. Check publication history before retrying.");
      }
    } finally {
      setWorking(false);
    }
  };

  const rollback = async (targetVersion: number) => {
    if (disabled || !readiness?.publicationEnabled || readiness.publishingEntitled !== true ||
        currentVersion === null || targetVersion === currentVersion || working) return;
    setRollbackTarget(targetVersion);
  };

  const confirmRollback = async () => {
    const targetVersion = rollbackTarget;
    if (targetVersion === null || disabled || currentVersion === null || targetVersion === currentVersion || working) return;
    setWorking(true);
    setError("");
    setMessage("");
    try {
      // Recheck entitlement and publication version at confirmation time. The
      // server still enforces both; this avoids submitting a stale UI decision.
      const { response: readinessResponse, data: latestReadiness } = await requestPublicationJson<Readiness & { error?: string }>(
        "/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness",
        { cache: "no-store" },
        15_000,
      );
      if (!readinessResponse.ok) {
        setReadiness(null);
        setCurrentVersion(null);
        setPublications([]);
        setNextBeforeVersion(null);
        throw new Error(latestReadiness.error ?? "Publishing access could not be rechecked.");
      }
      setReadiness(latestReadiness);
      setCurrentVersion(latestReadiness.currentPublicationVersion);
      if (!latestReadiness.publicationEnabled || latestReadiness.publishingEntitled !== true) {
        throw new Error("Publishing access is no longer active. Refresh your status before restoring a version.");
      }
      if (latestReadiness.currentPublicationVersion !== currentVersion) {
        throw new Error("The current publication changed. Refresh status and review the latest version before restoring.");
      }
      const { response, data: result } = await requestPublicationJson<{
        ok?: boolean;
        publication?: { publication_version?: number };
        message?: string;
        error?: string;
      }>(
        "/api/sites/" + encodeURIComponent(siteId) + "/publications/" + targetVersion + "/rollback",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedPublicationVersion: currentVersion }),
        },
        25_000,
      );
      if (!response.ok || !result.ok || !result.publication?.publication_version) {
        throw new Error(result.message ?? result.error ?? "The rollback could not be created.");
      }
      setCurrentVersion(result.publication.publication_version);
      setMessage("Restored version " + targetVersion + " as new version " + result.publication.publication_version + ".");
      try {
        await refresh();
      } catch {
        setReadiness(null);
        setCurrentVersion(null);
        setPublications([]);
        setNextBeforeVersion(null);
        setError("The restore succeeded, but its latest status could not be refreshed. Use Check status to verify it.");
      }
      if (historyOpen) {
        try { await refreshHistory(); } catch (cause) {
          setHistoryError(cause instanceof Error ? cause.message : "Publication history could not be refreshed.");
        }
      }
    } catch (cause) {
      // A restore is an append-only publication. If its response is lost,
      // verify the latest immutable history row before offering another retry.
      let confirmed = false;
      try {
        const { response: statusResponse, data: latestStatus } = await requestPublicationJson<Readiness & { error?: string }>(
          "/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness",
          { cache: "no-store" },
          10_000,
        );
        const { response: historyResponse, data: latestHistory } = await requestPublicationJson<{
          publications?: Publication[];
          error?: string;
        }>(
          "/api/sites/" + encodeURIComponent(siteId) + "/publications?limit=1",
          { cache: "no-store" },
          10_000,
        );
        const latest = latestHistory.publications?.[0];
        if (statusResponse.ok && historyResponse.ok && latest &&
            latestStatus.currentPublicationVersion === latest.publication_version &&
            latest.publication_version > currentVersion &&
            latest.action === "rollback" &&
            latest.based_on_publication_version === targetVersion) {
          setReadiness(latestStatus);
          setCurrentVersion(latest.publication_version);
          setLatestPublication(latest);
          setMessage("Restored version " + targetVersion + " as new version " + latest.publication_version + ". Publication history confirmed the restore after the response was interrupted.");
          confirmed = true;
        }
      } catch {
        // Keep the original failure if authoritative confirmation is unavailable.
      }
      if (!confirmed) setError(cause instanceof Error ? cause.message : "The rollback could not be created. Check publication history before retrying.");
    } finally {
      setWorking(false);
      setRollbackTarget(null);
    }
  };

  const presentation = getPublicationPresentation(currentVersion, readiness?.publishingEntitled, readiness?.publicationEnabled, readiness?.publicSiteAvailable);
  const alreadyPublished = readiness?.publishingEntitled === true && isDraftAlreadyPublished(currentVersion, latestPublication, draftRevision);
  const visibleStatus = loading ? "Checking status…" : error && !readiness ? "Status unavailable" : presentation.status;
  const publicUrl = getPublicSitePath(siteId, currentVersion, readiness?.publishingEntitled, readiness?.publicationEnabled, readiness?.publicSlug, readiness?.publicSiteAvailable);
  const paidOption = !disabled && !addressPending && !loading && !working && !hasUnsavedChanges && !saving && documentValid && !publishFailed
    ? trialPlanLabel(readiness) : null;
  const billingUrl = "/dashboard/billing?site=" + encodeURIComponent(siteId) + "&returnTo=" + encodeURIComponent("/dashboard/sites/" + siteId + "/edit") + "#publishing-plans";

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
          <h2>Website status</h2>
          <p>Check your link and publishing access below.</p>
        </div>
        <span className="bmw-publication-version" aria-live="polite">{visibleStatus}</span>
      </div>
      {disabled ? <p className="bmw-publication-blocker">Publishing and version restoration are paused until the deletion request is cancelled.</p> : null}
      {loading ? <p role="status">Checking your website status…</p> : null}
      {error ? <p className="bmw-publication-error" role="alert">{error}</p> : null}
      {readiness && !readiness.publicationEnabled ? (
        <p className="bmw-publication-blocker">Publishing is temporarily unavailable. Your saved website and draft have not been changed.</p>
      ) : null}
      {readiness?.complimentaryPublishing ? <div className="bmw-publication-success bmw-publication-complimentary" role="status"><strong>Free publishing active</strong><details><summary>About complimentary access</summary><p>No payment is required while this website remains eligible for complimentary access. Publishing access is checked again before each publication.</p></details></div> : null}
      {readiness?.trialEligible ? <div className="bmw-publication-success bmw-publication-trial" role="status">
        <strong>Free 24-hour publishing trial available</strong>
        <p>Starts when your site goes live. No auto-renewal. You can also skip the trial and pay to publish now.</p>
      </div> : null}
      {readiness?.entitlementSource === "trial" && readiness.trialExpiresAt ? <div className="bmw-publication-success" role="status">
        <strong>Trial active</strong>
        <p>Your website is published free until {formatIndiaDateTime(readiness.trialExpiresAt)}. Republishing will not extend this expiry. The server remains the source of truth for expiry.</p>
      </div> : null}
      {readiness?.trialUsed && !readiness.publishingEntitled && !readiness.blockers.some((blocker) => /trial.*(expired|ended)|(expired|ended).*trial/i.test(blocker)) ? <p className="bmw-publication-blocker">Your free trial has expired. Your website and saved data are safe, and editing remains free. Review a publishing plan to make the website public again.</p> : null}
      {readiness ? getPublicationBlockers(readiness.blockers, readiness.complimentaryPublishing, readiness.blockerCodes).map((blocker) => <p className="bmw-publication-blocker" key={blocker}>{blocker}</p>) : null}
      {readiness?.status === "published" && !readiness.publishingEntitled ? <p className="bmw-publication-blocker">This website has a saved publication, but visitors cannot open it until publishing access is renewed.</p> : null}
      {hasUnsavedChanges ? <p className="bmw-publication-blocker">Save your draft before publishing. Unsaved editor changes are never published.</p> : null}
      {!documentValid ? <p className="bmw-publication-blocker">Fix document validation issues before publishing.</p> : null}
      {readiness?.publicationEnabled && !disabled && <SiteLinkEditor key={siteId} siteId={siteId}
        publicSlug={readiness.publicSlug ?? undefined} publicOrigin={publicOrigin} setup={currentVersion === null}
        disabled={working || loading} onPendingChange={setAddressPending} onSaved={slug=>setReadiness(old=>old ? {...old,publicSlug:slug} : old)} />}
      {addressPending && <p role="status">Reserve the address or keep the current address before publishing.</p>}
      <div className="bmw-publication-actions">
        {working ? (
          <button type="button" className="bmw-publication-primary" disabled>
            {currentVersion === null ? "Publishing…" : "Updating website…"}
          </button>
        ) : alreadyPublished ? (
          publicUrl ? <a className="bmw-publication-primary" href={publicUrl} target="_blank" rel="noopener noreferrer">Visit website</a>
            : <button type="button" className="bmw-publication-primary" onClick={() => void refreshStatus()} disabled={loading}>Check public availability</button>
        ) : readiness?.publicationEnabled && readiness.publishingEntitled !== true && !readiness.trialEligible && !readiness.complimentaryPublishing && !disabled ? (
          hasUnsavedChanges || saving || addressPending ? (
            <button type="button" className="bmw-publication-primary" disabled>{addressPending ? "Finish website address setup" : currentVersion !== null ? "Save your draft before renewing" : "Save your draft before choosing a plan"}</button>
          ) : (
            <Link className="bmw-publication-primary" href={billingUrl}>{currentVersion !== null ? "Renew website" : "Choose a publishing plan"}</Link>
          )
        ) : (
          <button type="button" className="bmw-publication-primary" onClick={publishFailed && readiness?.trialEligible ? () => void refreshStatus() : readiness?.trialEligible ? () => setConfirmTrialActivation(true) : publish} disabled={disabled || addressPending || loading || !readiness?.canPublish || hasUnsavedChanges || saving || !documentValid}>
            {alreadyPublished ? "Visit website" : !readiness ? "Check status to publish" : readiness.publicationEnabled ? publishFailed && readiness.trialEligible ? "Check trial status" : publishFailed ? "Retry publishing" : getPublicationOfferLabel(readiness.complimentaryPublishing, currentVersion !== null, readiness.trialEligible === true) : "Publishing unavailable"}
          </button>
        )}
        {paidOption && <Link className="bmw-publication-paid" href={billingUrl}>{paidOption} →</Link>}
        {publicUrl ? (
          <>
            <span className="bmw-publication-url" title={publicOrigin + publicUrl}>Public link ready</span>
            <button type="button" onClick={() => void copyPublicLink()} disabled={working}>
              {linkCopied ? "Link copied" : "Copy link"}
            </button>
            {!alreadyPublished ? <a href={publicUrl} target="_blank" rel="noopener noreferrer">View website ↗</a> : null}
            <Link href={"/dashboard#site-" + encodeURIComponent(siteId)} className="bmw-publication-manage-link">Edit website link in My Sites</Link>
          </>
        ) : null}
        <div className="bm-review-tools">
          <Link className="bmw-publication-manage-link" href={"/dashboard/sites/" + encodeURIComponent(siteId) + "/preview"}>Preview private draft</Link>
          <button type="button" onClick={() => void refreshStatus()} disabled={loading || working}>Refresh status</button>
        </div>
      </div>
      {message ? <p className="bmw-publication-success" role="status">{message}</p> : null}
      {confirmTrialActivation ? <div className="ss-exit-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmTrialActivation(false); }}>
        <section className="ss-exit-dialog" role="dialog" aria-modal="true" tabIndex={-1} autoFocus aria-labelledby="bmw-trial-confirm-title" aria-describedby="bmw-trial-confirm-description" onKeyDown={(event) => { if (event.key === "Escape") setConfirmTrialActivation(false); }}>
          <p className="ss-exit-dialog-kicker">FREE PUBLISHING TRIAL</p>
          <h2 id="bmw-trial-confirm-title">Start your 24-hour free trial?</h2>
          <p id="bmw-trial-confirm-description">Your website will become public after successful publication. The 24-hour period starts at that point. No payment method is needed, there are no automatic charges, and republishing during the trial is free.</p>
          <div className="ss-exit-dialog-actions">
            <button type="button" onClick={() => setConfirmTrialActivation(false)}>Not now</button>
            <button type="button" className="ss-exit-dialog-primary" disabled={working || loading} onClick={() => { setConfirmTrialActivation(false); void publish(); }}>Publish and start free trial</button>
          </div>
        </section>
      </div> : null}
      {rollbackTarget !== null ? <div className="ss-exit-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !working) setRollbackTarget(null); }}>
        <section className="ss-exit-dialog" role="dialog" aria-modal="true" tabIndex={-1} autoFocus aria-labelledby="bmw-rollback-title" aria-describedby="bmw-rollback-description" onKeyDown={(event) => { if (event.key === "Escape" && !working) setRollbackTarget(null); }}>
          <p className="ss-exit-dialog-kicker">PUBLICATION HISTORY</p>
          <h2 id="bmw-rollback-title">Restore version {rollbackTarget}?</h2>
          <p id="bmw-rollback-description">Your live website will be restored to the selected version. The current version will remain in your history.</p>
          <div className="ss-exit-dialog-actions">
            <button type="button" disabled={working} onClick={() => setRollbackTarget(null)}>Cancel</button>
            <button type="button" className="ss-exit-dialog-primary" disabled={working} onClick={() => void confirmRollback()}>{working ? "Restoring…" : "Restore version"}</button>
          </div>
        </section>
      </div> : null}
      {readiness?.publicationEnabled ? (
        <details className="bmw-publication-history" onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
          <summary>Manage publication versions</summary>
          {historyError ? <p className="bmw-publication-error" role="alert">{historyError}</p> : null}
          {historyLoading ? <p role="status">Loading publication history…</p> : null}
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
              <span>{publication.action === "rollback" ? "Restored version" : "Published"}</span>
              <time dateTime={publication.created_at}>{formatIndiaDateTime(publication.created_at)}</time>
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
