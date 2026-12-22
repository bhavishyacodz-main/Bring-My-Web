"use client";

import React, { useRef, useState } from "react";

export default function UniversalFormSection({ section, preview = true, onSubmitUnifiedForm }) {
  const p = section?.props || {};
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const locked = useRef(false);
  const unavailable = preview || typeof onSubmitUnifiedForm !== "function";

  async function submit(event) {
    event.preventDefault();
    if (unavailable || locked.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      name: String(data.get("name") || "").trim(),
      email: String(data.get("email") || "").trim(),
      phone: String(data.get("phone") || "").trim(),
      message: String(data.get("message") || "").trim(),
      consent: data.get("consent") === "on",
      website: String(data.get("website") || "").trim(),
    };
    if (!payload.consent || !payload.name || !payload.email || payload.name.length > 100 || payload.email.length > 254 || payload.message.length > 4000) {
      setError("Please check your name, email and message.");
      return;
    }
    locked.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await onSubmitUnifiedForm(payload);
      form.reset();
      setSuccess(p.successMessage || "Thank you. Your message has been received.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your message could not be sent. Please try again.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <section id={section?.id} className="dimw-section dimw-enquiry" data-section-id={section?.id} data-section-type="universal_form" data-layout-variant={p.layoutVariant || ""}>
      <div className="dimw-form-card dimw-form-card--modern">
        <div className="dimw-form-intro">
          <span className="dimw-eyebrow">CONTACT</span>
          <h2>{p.title || "Get in touch"}</h2>
          <p>{p.description || "Send us a message and we will get back to you."}</p>
        </div>
        <form onSubmit={submit}>
          <input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1 }} />
          <label>{p.nameLabel || "Your name"}<input name="name" autoComplete="name" required maxLength={100} disabled={unavailable || busy} /></label>
          <label>{p.emailLabel || "Email"}<input name="email" type="email" autoComplete="email" required maxLength={254} disabled={unavailable || busy} /></label>
          <label>{p.messageLabel || "Message"}<textarea name="message" rows={4} maxLength={4000} disabled={unavailable || busy} /></label>
          <label className="dimw-form-consent"><input name="consent" type="checkbox" required disabled={unavailable || busy} /><span>By submitting, you agree that this website owner may use these details to respond to your enquiry. Do not include sensitive personal information.</span></label>
          <button className="dimw-button" type="submit" disabled={unavailable || busy}>{busy ? "Sending…" : p.submitLabel || "Send message"}</button>
          {preview ? <p className="dimw-form-note">Form preview — submissions are not sent.</p> : null}
          {unavailable && !preview ? <p className="dimw-form-note">Message delivery is not configured for this page yet.</p> : null}
          {success ? <p className="dimw-form-success" role="status" aria-live="polite">{success}</p> : null}
          {error ? <p className="dimw-form-error" role="alert">{error}</p> : null}
        </form>
      </div>
    </section>
  );
}
