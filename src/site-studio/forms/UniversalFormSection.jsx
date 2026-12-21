import React, { useState } from "react";
import { UNIVERSAL_FORM_REGISTRY } from "./form-catalogue.js";
import UniversalFormLibrarySection from "./UniversalFormLibrarySection.jsx";
import { buildLegacyEnquiryPayload } from "./form-submission.js";

function Field({ field, disabled }) {
  const common = {
    id: field.id,
    name: field.id,
    required: Boolean(field.required),
    placeholder: field.placeholder || "",
    maxLength: field.constraints?.maxLength,
    disabled,
    "aria-required": field.required ? "true" : "false"
  };
  return (
    <label className="dimw-universal-form__field" htmlFor={field.id}>
      <span>{field.label}{field.required ? <span aria-hidden="true"> *</span> : null}</span>
      {field.type === "textarea"
        ? <textarea {...common} rows={5} minLength={field.constraints?.minLength} />
        : <input {...common} type={field.type === "email" || field.type === "tel" ? field.type : "text"} autoComplete={field.mapping === "sender_name" ? "name" : field.mapping === "sender_email" ? "email" : field.mapping === "sender_phone" ? "tel" : "off"} />}
    </label>
  );
}

export default function UniversalFormSection({ section, preview = true, onSubmitEnquiry, onSubmitUnifiedForm, privacyConfig }) {
  const props = section?.props || {};
  const definition = UNIVERSAL_FORM_REGISTRY.get(props.formId, props.formVersion);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  if (props.formConfig) return <UniversalFormLibrarySection section={section} preview={preview} onSubmitUnifiedForm={onSubmitUnifiedForm} privacyConfig={privacyConfig} />;
  if (!definition) {
    return <section className="dimw-universal-form dimw-universal-form--unavailable" data-section-id={section?.id} data-section-type="universal_form">
      <p>This form is unavailable in this version of the website.</p>
    </section>;
  }
  const layoutId = definition.layouts.some((layout) => layout.layoutId === props.layoutId && layout.layoutVersion === props.layoutVersion)
    ? props.layoutId : definition.layouts[0].layoutId;
  const layoutClass = layoutId === "form.minimal" ? "dimw-universal-form--minimal" : "dimw-universal-form--card";
  const unavailable = preview || definition.submission.mode !== "mapped-enquiry" || typeof onSubmitEnquiry !== "function";
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (unavailable || busy) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(definition.fields.map((field) => [field.id, String(new FormData(form).get(field.id) || "")]));
    let payload;
    try {
      payload = buildLegacyEnquiryPayload(definition, values);
    } catch (validationError) {
      setError(validationError.message || "Please check the form and try again.");
      setStatus("");
      return;
    }
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await onSubmitEnquiry(payload);
      form.reset();
      setStatus("Thank you. Your enquiry has been received.");
    } catch {
      setError("We couldn't send your enquiry just now. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section id={section.id} className={"dimw-universal-form " + layoutClass} data-section-id={section.id} data-section-type="universal_form">
      <div className="dimw-universal-form__inner">
        <div className="dimw-universal-form__intro">
          <h2>{props.titleOverride || definition.title}</h2>
          <p>{props.descriptionOverride || definition.description}</p>
        </div>
        <form className="dimw-universal-form__body" onSubmit={handleSubmit}>
          {definition.fields.map((field) => <Field key={field.id} field={field} disabled={unavailable || busy} />)}
          <button type="submit" disabled={unavailable || busy}>{busy ? "Sending…" : props.submitLabelOverride || "Send message"}</button>
          {unavailable ? <p className="dimw-universal-form__notice">Form preview — submissions are disabled.</p> : null}
          {error ? <p className="dimw-universal-form__error" role="alert">{error}</p> : null}
          {status ? <p className="dimw-universal-form__success" role="status">{status}</p> : null}
        </form>
      </div>
    </section>
  );
}
