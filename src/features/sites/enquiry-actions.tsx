"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Action = "read" | "unread" | "replied" | "unreplied" | "archive" | "restore";
type WorkflowResult = { ok?: boolean; error?: string; workflow?: { read_at: string | null; replied_at: string | null; archived_at: string | null } };

function notifyWorkflowChanged() {
  window.dispatchEvent(new Event("bmw-enquiry-workflow-change"));
  if (typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel("bmw-enquiry-workflow");
      channel.postMessage({ type: "changed" });
      channel.close();
    } catch {
      // Local refresh and polling remain available when cross-tab messaging is blocked.
    }
  }
}

export function EnquiryActions({ enquiryId, readAt, repliedAt, archivedAt }: {
  enquiryId: string; readAt: string | null; repliedAt: string | null; archivedAt: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [locallyArchived, setLocallyArchived] = useState(Boolean(archivedAt));
  const [undoAvailable, setUndoAvailable] = useState(false);
  const [archivedAtSnapshot, setArchivedAtSnapshot] = useState(archivedAt);
  const inFlight = useRef(false);
  const undoTimer = useRef<number | null>(null);

  if (archivedAtSnapshot !== archivedAt) {
    setArchivedAtSnapshot(archivedAt);
    setLocallyArchived(Boolean(archivedAt));
    if (archivedAt) setUndoAvailable(false);
  }

  useEffect(() => () => {
    if (undoTimer.current !== null) window.clearTimeout(undoTimer.current);
  }, []);

  async function update(action: Action) {
    if (inFlight.current) return;
    inFlight.current = true;
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/dashboard/enquiries/" + encodeURIComponent(enquiryId), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
        signal: AbortSignal.timeout(12000),
      });
      let result: WorkflowResult;
      try { result = await response.json() as WorkflowResult; }
      catch (cause) { if (cause instanceof Error && (cause.name === "TimeoutError" || cause.name === "AbortError")) throw cause; throw new Error("The server returned an invalid response. Refresh to check the enquiry status."); }
      if (!response.ok || result.ok !== true || !result.workflow) throw new Error(result.error || "Could not confirm the enquiry update.");
      const labels: Record<Action, string> = {
        read: "Marked as read", unread: "Marked as unread", replied: "Marked as replied",
        unreplied: "Marked as not replied", archive: "Enquiry archived", restore: "Enquiry restored",
      };
      setSuccess(action === "archive" ? "Enquiry archived. You can undo this for 10 seconds." : labels[action]);
      notifyWorkflowChanged();

      if (action === "archive") {
        setLocallyArchived(true);
        setUndoAvailable(true);
        if (undoTimer.current !== null) window.clearTimeout(undoTimer.current);
        undoTimer.current = window.setTimeout(() => {
          setUndoAvailable(false);
          startTransition(() => router.refresh());
        }, 10000);
      } else {
        if (undoTimer.current !== null) window.clearTimeout(undoTimer.current);
        undoTimer.current = null;
        setUndoAvailable(false);
        setLocallyArchived(action === "restore" ? false : Boolean(archivedAt));
        startTransition(() => router.refresh());
      }
    } catch (cause) {
      setError(cause instanceof Error && (cause.name === "TimeoutError" || cause.name === "AbortError")
        ? "The update is taking longer than expected. Refresh to verify its status."
        : cause instanceof Error ? cause.message : "Could not update this enquiry.");
      notifyWorkflowChanged();
      startTransition(() => router.refresh());
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const disabled = pending || saving;
  return (
    <div className="bmw-enquiry-actions" aria-busy={disabled}>
      {locallyArchived ? (
        undoAvailable ? (
          <button type="button" disabled={disabled} onClick={() => void update("restore")}>Undo archive</button>
        ) : (
          <button type="button" disabled={disabled} onClick={() => void update("restore")}>{disabled ? "Updating…" : "Restore to inbox"}</button>
        )
      ) : (
        <>
          <button type="button" disabled={disabled} onClick={() => void update(readAt ? "unread" : "read")}>{disabled ? "Updating…" : readAt ? "Mark as unread" : "Mark as read"}</button>
          <button type="button" disabled={disabled} onClick={() => void update(repliedAt ? "unreplied" : "replied")}>{repliedAt ? "Mark as not replied" : "Mark as replied"}</button>
          <button type="button" disabled={disabled} onClick={() => void update("archive")}>Archive enquiry</button>
        </>
      )}
      {success ? <span className="bmw-enquiry-action-success" role="status">{success}</span> : null}
      {error ? <span className="bmw-enquiry-action-error" role="alert">{error}</span> : null}
    </div>
  );
}

export function EnquiryContactActions({ email, phone, consentAt }: { email: string; phone: string; consentAt: string | null }) {
  const phoneDigits = phone.replace(/\D/g, "");
  // Match the explicit India-first normalization policy used by the intake database function.
  const indiaDefaulted = !phone.trim().startsWith("+") && (phoneDigits.length === 10 || (phoneDigits.length === 11 && phoneDigits.startsWith("0")));
  const whatsappDigits = phone.trim().startsWith("+")
    ? phoneDigits
    : phoneDigits.length === 10 ? "91" + phoneDigits
    : phoneDigits.length === 11 && phoneDigits.startsWith("0") ? "91" + phoneDigits.slice(1)
    : phoneDigits;
  const validPhone = /^[1-9]\d{7,14}$/.test(whatsappDigits);
  const telPhone = "+" + whatsappDigits;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const consentTime = consentAt ? Date.parse(consentAt) : Number.NaN;
  const [mountedAt] = useState(() => Date.now());
  const canContact = Number.isFinite(consentTime) && consentTime <= mountedAt;
  const [copyFeedback, setCopyFeedback] = useState("");
  const [reply, setReply] = useState("Hi! Thank you for contacting us through our website. How can we help you today?");
  const [composerOpen, setComposerOpen] = useState(false);
  const composerId = useId();
  const copyTimer = useRef<number | null>(null);
  useEffect(() => () => { if (copyTimer.current !== null) window.clearTimeout(copyTimer.current); }, []);

  async function copy(label: string, value: string) {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      setCopyFeedback(label + " copied");
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopyFeedback(""), 2500);
    } catch {
      setCopyFeedback("Clipboard unavailable. Select the contact detail to copy it manually.");
    }
  }
  return (
    <div className="bmw-enquiry-contact-actions">
      {phone ? <span className="bmw-enquiry-contact-value">{phone}</span> : null}
      {email ? <span className="bmw-enquiry-contact-value">{email}</span> : null}
      {phone ? <button type="button" onClick={() => void copy("Phone", phone)}>Copy phone</button> : null}
      {email ? <button type="button" onClick={() => void copy("Email", email)}>Copy email</button> : null}
      {canContact && validPhone ? <>
        <button type="button" className="bmw-enquiry-primary-contact" aria-expanded={composerOpen} aria-controls={composerOpen ? composerId : undefined} onClick={() => setComposerOpen((value) => !value)}>Reply on WhatsApp</button>
        {composerOpen ? <div id={composerId} className="bmw-enquiry-reply-composer">
          <label>Editable reply
            <textarea rows={3} maxLength={1000} value={reply} onChange={(event) => setReply(event.target.value)} />
          </label>
          {reply.trim() ? <a href={"https://wa.me/" + whatsappDigits + "?text=" + encodeURIComponent(reply.trim())} target="_blank" rel="noopener noreferrer">Continue to WhatsApp</a> : <button type="button" disabled>Enter a reply to continue</button>}
          <small>WhatsApp opens with your draft. You must send it yourself.</small>
        </div> : null}
      </> : null}
      {canContact && validPhone ? <a href={"tel:" + telPhone}>Call</a> : null}
      {canContact && validEmail ? <a href={"mailto:" + email}>Email</a> : null}
      {!canContact ? <span className="bmw-enquiry-consent">Contact unavailable: valid recorded consent is required.</span> : null}
      {phone && canContact && !validPhone ? <span className="bmw-enquiry-consent">The submitted phone number is invalid.</span> : null}
      {phone && canContact && indiaDefaulted ? <span className="bmw-enquiry-consent">This local number is treated as Indian (+91).</span> : null}
      {copyFeedback ? <span role="status" className="bmw-enquiry-copy-feedback">{copyFeedback}</span> : null}
    </div>
  );
}
