"use client";

import { useState } from "react";
import { supportDraft, supportEmail } from "./contact";

export function SupportForm() {
  const [draft, setDraft] = useState<ReturnType<typeof supportDraft>>();
  const [feedback, setFeedback] = useState("");
  return <form onChange={() => { setDraft(undefined); setFeedback(""); }} onSubmit={event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const details = String(values.get("details")).trim();
    if (!details) { setFeedback("Describe the problem before continuing."); return; }
    setDraft(supportDraft(String(values.get("topic")), String(values.get("reference")), details));
  }}>
    <label>What went wrong?
      <select name="topic">{["Sign-in or account", "Editing or uploading", "Publishing or website link", "Payment", "Affiliate or payout", "Something else"].map(item => <option key={item}>{item}</option>)}</select>
    </label>
    <label>Website name or order reference (optional)<input name="reference" maxLength={100}/></label>
    <label>What happened?
      <textarea required name="details" rows={5} maxLength={700} placeholder="What were you trying to do? Include the error message and device if you can."/>
    </label>
    <small>Leave out passwords, OTPs, payment details and private links. Attach a redacted screenshot in your email if helpful.</small>
    {!draft ? <button type="submit">Prepare email</button> :
      <section aria-label="Prepared email">
        <p role="status">Ready to send. Open your email app and press Send, or copy this report and email it to {supportEmail}.</p>
        <textarea aria-label="Your report" readOnly rows={5} value={draft.text} onFocus={e => e.target.select()}/>
        {draft.href.length < 1900 && <a className="bm-help-send" href={draft.href}>Open email app</a>}
        <button type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(draft.text); setFeedback("Report copied. Paste it into your email."); }
          catch { setFeedback("Select the report above and copy it manually."); }
        }}>Copy report</button>
      </section>}
    <span role="status">{feedback}</span>
  </form>;
}
