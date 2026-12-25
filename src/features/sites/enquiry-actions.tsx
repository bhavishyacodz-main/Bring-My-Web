"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Action = "read" | "unread" | "replied" | "unreplied" | "archive" | "restore";

export function EnquiryActions({ enquiryId, readAt, repliedAt, archivedAt }: {
  enquiryId: string; readAt: string | null; repliedAt: string | null; archivedAt: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function update(action: Action) {
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/dashboard/enquiries/" + encodeURIComponent(enquiryId), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update this enquiry.");
      window.dispatchEvent(new Event("bmw-enquiry-workflow-change"));
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this enquiry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bmw-enquiry-actions">
      {archivedAt ? (
        <button type="button" disabled={pending || saving} onClick={() => void update("restore")}>Restore</button>
      ) : (
        <>
          <button type="button" disabled={pending || saving} onClick={() => void update(readAt ? "unread" : "read")}>{readAt ? "Mark unread" : "Mark as read"}</button>
          <button type="button" disabled={pending || saving} onClick={() => void update(repliedAt ? "unreplied" : "replied")}>{repliedAt ? "Undo replied" : "Mark as replied"}</button>
          <button type="button" disabled={pending || saving} onClick={() => void update("archive")}>Archive</button>
        </>
      )}
      {error ? <span className="bmw-enquiry-action-error" role="status">{error}</span> : null}
    </div>
  );
}

export function EnquiryContactActions({ email, phone, consentAt }: { email: string; phone: string; consentAt: string | null }) {
  const digits = phone.replace(/\D/g, "");
  const whatsappDigits = digits.length === 10 ? "91" + digits : digits.length === 11 && digits.startsWith("0") ? "91" + digits.slice(1) : digits;
  const validPhone = whatsappDigits.length >= 8 && whatsappDigits.length <= 15;
  const validEmail = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
  const canContact = Boolean(consentAt);
  const [copyFeedback, setCopyFeedback] = useState("");
  async function copy(label: string, value: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      setCopyFeedback(label + " copied");
    } catch {
      setCopyFeedback("Copy is unavailable in this browser");
    }
  }
  return (
    <div className="bmw-enquiry-contact-actions">
      {phone ? <span className="bmw-enquiry-contact-value">{phone}</span> : null}
      {email ? <span className="bmw-enquiry-contact-value">{email}</span> : null}
      {phone ? <button type="button" onClick={() => void copy("Number", phone)}>Copy number</button> : null}
      {email ? <button type="button" onClick={() => void copy("Email", email)}>Copy email</button> : null}
      {phone && validPhone && canContact ? <a href={"https://wa.me/" + whatsappDigits} target="_blank" rel="noopener noreferrer">WhatsApp</a> : null}
      {phone && validPhone && canContact ? <a href={"tel:" + phone}>Call</a> : null}
      {email && validEmail && canContact ? <a href={"mailto:" + email}>Email</a> : null}
      {copyFeedback ? <span role="status" className="bmw-enquiry-copy-feedback">{copyFeedback}</span> : null}
    </div>
  );
}
