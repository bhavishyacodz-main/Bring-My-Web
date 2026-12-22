import React, { useMemo, useRef, useState } from "react";
import { buildUniversalFormSubmission } from "./form-submission.js";
import { safePublicFormAutocomplete } from "./guardian-form-autocomplete.js";
import { buildFormPrivacyNotice, resolveFormPrivacyConfig, validateFormPrivacyChoices } from "./privacy-contract.js";
import { validateUniversalFormLibraryDefinition } from "./universal-form-library.js";

function localDateValue(timestamp) {
  const now = new Date(timestamp);
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function FieldControl({ field, disabled, errorId, inputId }) {
  const [renderTimestamp] = useState(() => Date.now());
  const common = {
    id: inputId,
    name: field.fieldId,
    required: Boolean(field.required),
    disabled,
    "aria-required": field.required ? "true" : "false",
    "aria-describedby": errorId,
    placeholder: field.placeholder || undefined
  };
  if (field.type === "textarea") return <textarea {...common} rows={field.display?.rows || 4} maxLength={field.validation?.maxLength} minLength={field.validation?.minLength} />;
  if (field.type === "select") return <select {...common} defaultValue=""><option value="" disabled>{field.placeholder || "Choose an option"}</option>{(field.options || []).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>;
  if (field.type === "rating") return <div className="dimw-form-v2__rating" role="radiogroup" aria-label={field.label}>{[1,2,3,4,5].map(star => <label key={star}><input type="radio" name={field.fieldId} value={star} required={field.required} disabled={disabled} /><span aria-hidden="true">★</span><span className="dimw-form-v2__sr-only">{star} of 5</span></label>)}</div>;
  const type = field.type === "phone" ? "tel" : field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "email" ? "email" : "text";
  const minDate = field.type === "date" && field.validation?.allowPastDates === false ? localDateValue(renderTimestamp) : undefined;
  const maxDate = field.type === "date" && field.validation?.maxFutureDays ? new Date(renderTimestamp + field.validation.maxFutureDays * 86400000).toISOString().slice(0,10) : undefined;
  return <input {...common} type={type} inputMode={field.type === "phone" ? "tel" : field.type === "number" ? "numeric" : undefined}
    autoComplete={safePublicFormAutocomplete(field)} min={field.validation?.min ?? minDate} max={field.validation?.max ?? maxDate}
    step={field.type === "number" ? 1 : undefined} minLength={field.validation?.minLength} maxLength={field.validation?.maxLength} />;
}

export default function UniversalFormLibrarySection({ section, preview = true, onSubmitUnifiedForm, privacyConfig }) {
  const rawFormConfig = section?.props?.formConfig;
  let form = null;
  try { form = typeof rawFormConfig === "string" ? JSON.parse(rawFormConfig) : rawFormConfig; } catch { form = null; }
  const formRef = useRef(null);
  const submitLock = useRef(false);
  const pendingSubmission = useRef(null);
  const fieldInputId = field => section.id + "-" + field.fieldId;
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const orderedFields = useMemo(() => [...(Array.isArray(form?.fields) ? form.fields : [])].sort((a,b) => (a.display?.order || 0) - (b.display?.order || 0)), [form]);
  let validDefinition = false;
  try { validDefinition = validateUniversalFormLibraryDefinition(form); } catch { validDefinition = false; }
  if (!validDefinition) return <section className="dimw-universal-form dimw-universal-form--unavailable"><p>This form version is unavailable or invalid.</p></section>;
  const formPrivacyConfig = resolveFormPrivacyConfig(privacyConfig, form);
  let privacyNotice = null;
  if (formPrivacyConfig) {
    try { privacyNotice = buildFormPrivacyNotice(formPrivacyConfig, form); } catch { privacyNotice = null; }
  }
  const liveReady = typeof onSubmitUnifiedForm === "function" && Boolean(privacyNotice);
  const submit = async event => {
    event.preventDefault();
    if (submitLock.current || busy || (!preview && !liveReady)) return;
    submitLock.current = true;
    setSuccess("");
    setError("");
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const values = Object.fromEntries(orderedFields.map(field => [field.fieldId, data.get(field.fieldId)]));
    try {
      const envelope = buildUniversalFormSubmission(form, values);
      if (!preview) {
        if (!privacyNotice) throw new TypeError("This form is not accepting responses because its privacy notice has not been approved.");
        const privacyChoices = Object.fromEntries(
          privacyNotice.purposes.filter(purpose => purpose.requiresConsent)
            .map(purpose => [purpose.purposeId, Boolean(data.get("privacy_consent_" + purpose.purposeId))])
        );
        const privacyIssues = validateFormPrivacyChoices(formPrivacyConfig, privacyChoices);
        if (privacyIssues.length) throw new TypeError("Please review the privacy choices before submitting this form.");
        envelope.privacyNoticeVersion = privacyNotice.noticeVersion;
        envelope.privacyChoices = privacyChoices;
      }
      setBusy(true); setError(""); setSuccess("");
      if (preview) {
        setSuccess("Preview successful — no response was saved.");
      } else {
        // Reuse the request identity for an unchanged retry after an uncertain result.
        const {submissionId,...body}=envelope;
        const fingerprint=JSON.stringify(body);
        if(pendingSubmission.current?.fingerprint===fingerprint)envelope.submissionId=pendingSubmission.current.id;
        else pendingSubmission.current={fingerprint,id:submissionId};
        await onSubmitUnifiedForm(envelope);
        pendingSubmission.current=null;
        formElement.reset();
        setSuccess(form.successMessage?.headline || "Your response has been received.");
      }
    } catch (submissionError) {
      setError(submissionError?.message || "Please review the form and try again.");
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  };
  return <section id={section.id} className="dimw-universal-form dimw-universal-form--library" data-section-id={section.id} data-section-type="universal_form" data-form-id={form.formId}>
    <div className="dimw-universal-form__inner">
      <div className="dimw-universal-form__intro"><h2>{form.title}</h2><p>{form.description}</p></div>
      <form ref={formRef} className="dimw-universal-form__body dimw-form-v2__grid" onSubmit={submit}>
        {orderedFields.map(field => <div key={field.fieldId} className={"dimw-universal-form__field dimw-form-v2__field dimw-form-v2__field--" + (field.display?.width || "full")}>
          {field.type === "rating"
            ? <span className="dimw-form-v2__label">{field.label}{field.required ? <span aria-hidden="true"> *</span> : null}</span>
            : <label className="dimw-form-v2__label" htmlFor={fieldInputId(field)}>{field.label}{field.required ? <span aria-hidden="true"> *</span> : null}</label>}
          <FieldControl field={field} disabled={busy || (!preview && !liveReady)} inputId={fieldInputId(field)} errorId={fieldInputId(field) + "-error"} />
          {field.helperText ? <small>{field.helperText}</small> : null}
          <span id={fieldInputId(field) + "-error"} className="dimw-form-v2__error" />
        </div>)}
        {privacyNotice ? <aside className="dimw-universal-form__privacy" aria-label="Privacy information">
          <h3>How your information will be used</h3>
          <p><strong>Responsible entity:</strong> {privacyNotice.responsibleEntity}</p>
          <p><strong>Information requested:</strong></p>
          <ul>{privacyNotice.fields.map(field => <li key={field.fieldId}>{field.label} ({field.required ? "required" : "optional"}) — {field.purposeTitle}</li>)}</ul>
          <p><strong>Purposes:</strong></p>
          <ul>{privacyNotice.purposes.map(purpose => <li key={purpose.purposeId}>{purpose.title}: {purpose.description} Retention: {purpose.retention.days} days from {purpose.retention.anchor === "submitted_at" ? "submission" : purpose.retention.anchor === "closed_at" ? "case closure" : "last meaningful interaction"}.</li>)}</ul>
          <p><strong>Who may receive it:</strong> {privacyNotice.recipientCategories.join(", ")}</p>
          <p>{privacyNotice.rightsInstructions}</p>
          <p><a href={privacyNotice.privacyPolicyUrl} target="_blank" rel="noreferrer">Read the full privacy policy</a></p>
          <p>Privacy contact: <a href={"mailto:" + privacyNotice.contactEmail}>{privacyNotice.contactEmail}</a> · Grievance contact: <a href={"mailto:" + privacyNotice.grievanceEmail}>{privacyNotice.grievanceEmail}</a></p>
          {privacyNotice.purposes.filter(purpose => purpose.requiresConsent).map(purpose => <label key={purpose.purposeId} className="dimw-universal-form__privacy-choice">
            <input type="checkbox" name={"privacy_consent_" + purpose.purposeId} value="yes" required={purpose.kind === "service"} disabled={busy} />
            <span>{purpose.kind === "marketing" ? "Optional: I agree to receive " : "I agree to the use of my information for "}{purpose.title}.</span>
          </label>)}
        </aside> : !preview ? <p className="dimw-universal-form__notice" role="status">This form is not accepting responses because its privacy notice has not been configured and approved.</p> : null}
        {form.disclosureNotice ? <p className="dimw-universal-form__notice dimw-form-v2__disclosure">{form.disclosureNotice}</p> : null}
        <button type="submit" disabled={busy || (!preview && !liveReady)}>{busy ? "Sending…" : form.submitButtonLabel}</button>
        {preview ? <p className="dimw-universal-form__notice">Interactive preview · submissions are simulated and are not saved.</p> : !liveReady && privacyNotice ? <p className="dimw-universal-form__notice">This form is awaiting secure response storage and is not accepting submissions yet.</p> : null}
        {error ? <p className="dimw-universal-form__error" role="alert">{error}</p> : null}
        {success ? <p className="dimw-universal-form__success" role="status">{success} <button type="button" className="dimw-form-v2__reset" onClick={() => { formRef.current?.reset(); setSuccess(""); }}>{preview ? "Reset preview" : "Send another response"}</button></p> : null}
      </form>
    </div>
  </section>;
}
