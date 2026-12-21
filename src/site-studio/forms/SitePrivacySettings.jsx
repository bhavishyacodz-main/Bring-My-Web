import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ShieldCheck, Save, ChevronDown, CheckCircle2 } from "lucide-react";
import { supabase } from "../../services/supabase/client.js";
import { validateSitePrivacyConfig } from "./privacy-contract.js";
import "./site-privacy-settings.css";
import "./privacy-renovation.css";

function readFormConfig(section) {
  const raw = section?.props?.formConfig;
  if (!raw) return null;
  try { return typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return null; }
}

function collectForms(document) {
  const sections = Array.isArray(document?.sections) ? document.sections : [];
  const seen = new Set();
  return sections
    .filter(section => section?.type === "universal_form")
    .map(section => readFormConfig(section))
    .filter(form => form?.formId && form?.formVersion && Array.isArray(form.fields))
    .filter(form => {
      const key = form.formId + "@" + form.formVersion;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function toFormState(config) {
  const purpose = config?.purposes?.find(item => item.kind === "service");
  return {
    entityName: config?.dataFiduciary?.name || "",
    contactEmail: config?.dataFiduciary?.contactEmail || "",
    grievanceEmail: config?.dataFiduciary?.grievanceEmail || "",
    privacyPolicyUrl: config?.privacyPolicyUrl || "",
    rightsInstructions: config?.rightsInstructions || "",
    recipientCategories: Array.isArray(config?.recipientCategories) ? config.recipientCategories.join("\n") : "",
    purposeTitle: purpose?.title || "",
    purposeDescription: purpose?.description || "",
    processingGround: purpose?.processingGround || "",
    otherGroundReviewNote: purpose?.otherGroundReviewNote || "",
    retentionAnchor: purpose?.retention?.anchor || "submitted_at",
    retentionDays: purpose?.retention?.days ? String(purpose.retention.days) : "",
    adultAudienceConfirmed: config?.intendedAudience === "adults",
    groundsReviewed: config?.ownerReviewedProcessingGrounds === true
  };
}

function nextNoticeVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value || "");
  return match ? match[1] + "." + match[2] + "." + (Number(match[3]) + 1) : "1.0.0";
}

export default function SitePrivacySettings({ activeDraft, onBack, onPublish, onSaved, externalError = "" }) {
  const forms = useMemo(() => collectForms(activeDraft?.document), [activeDraft?.document]);
  const [selectedKey, setSelectedKey] = useState("");
  const selectedForm = forms.find(form => form.formId + "@" + form.formVersion === selectedKey) || forms[0] || null;
  const [formState, setFormState] = useState(() => toFormState(null));
  const [savedConfig, setSavedConfig] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (forms.length && !forms.some(form => form.formId + "@" + form.formVersion === selectedKey)) {
      setSelectedKey(forms[0].formId + "@" + forms[0].formVersion);
    }
  }, [forms, selectedKey]);

  useEffect(() => {
    if (!selectedForm || !activeDraft?.projectId) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    setNotice("");
    const load = async () => {
      const { data, error: requestError } = await supabase
        .from("site_privacy_draft_configs")
        .select("config")
        .eq("project_id", activeDraft.projectId)
        .eq("form_id", selectedForm.formId)
        .eq("form_version", selectedForm.formVersion)
        .maybeSingle();
      if (requestError) throw requestError;
      if (active) {
        setSavedConfig(data?.config || null);
        setFormState(toFormState(data?.config || null));
        setDirty(false);
      }
    };
    load().catch(reason => {
      if (active) setError(reason.message || "Could not load the saved privacy settings.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [activeDraft?.projectId, selectedForm?.formId, selectedForm?.formVersion]);

  const update = (key, value) => {
    setDirty(true);
    setFormState(current => ({ ...current, [key]: value }));
  };

  const save = async event => {
    event.preventDefault();
    if (!selectedForm || !activeDraft?.draftId || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    const recipients = formState.recipientCategories.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    const config = {
      contract: "dimw.site-privacy",
      contractVersion: "1.0.0",
      noticeVersion: savedConfig ? nextNoticeVersion(savedConfig.noticeVersion) : "1.0.0",
      dataFiduciary: {
        name: formState.entityName.trim(),
        contactEmail: formState.contactEmail.trim(),
        grievanceEmail: formState.grievanceEmail.trim()
      },
      privacyPolicyUrl: formState.privacyPolicyUrl.trim(),
      rightsInstructions: formState.rightsInstructions.trim(),
      recipientCategories: recipients,
      purposes: [{
        purposeId: "respond_to_request",
        title: formState.purposeTitle.trim(),
        description: formState.purposeDescription.trim(),
        kind: "service",
        processingGround: formState.processingGround,
        ...(formState.processingGround === "other-reviewed" ? { otherGroundReviewNote: formState.otherGroundReviewNote.trim() } : {}),
        retention: {
          anchor: formState.retentionAnchor,
          days: Number(formState.retentionDays)
        }
      }],
      fieldPurposeMap: Object.fromEntries(selectedForm.fields.map(field => [field.fieldId, "respond_to_request"])),
      intendedAudience: formState.adultAudienceConfirmed ? "adults" : "not_confirmed",
      highRiskProcessing: false,
      ownerReviewedProcessingGrounds: formState.groundsReviewed,
      ownerApprovedAt: new Date().toISOString()
    };
    const issues = validateSitePrivacyConfig(config, selectedForm);
    if (issues.length) {
      setError(issues.map(issue => issue.message).join(" "));
      setSaving(false);
      return;
    }
    try {
      const { error: saveError } = await supabase.rpc("save_site_privacy_config", {
        p_site_draft_id: activeDraft.draftId,
        p_form_id: selectedForm.formId,
        p_form_version: selectedForm.formVersion,
        p_config: config
      });
      if (saveError) throw saveError;
      setSavedConfig(config);
      setFormState(toFormState(config));
      setDirty(false);
      setNotice("Saved. Your privacy notice will be attached when you publish.");
      onSaved?.();
    } catch (reason) {
      const message = String(reason?.message || "");
      setError(message.includes("site_form_not_in_draft")
        ? "This form changed in the draft. Reopen Privacy & Forms and review its fields."
        : message || "Could not save the privacy settings.");
    } finally {
      setSaving(false);
    }
  };

  return <main className="studio-app site-privacy-settings-page">
    <header className="studio-nav">
      <button className="studio-back" type="button" onClick={onBack}><ArrowLeft size={16}/> Back</button>
      <span className="studio-brand"><ShieldCheck size={17}/> PRIVACY SETUP</span>
      <span className="studio-user">{activeDraft?.name || "Website setup"}</span>
    </header>
    <section className="site-privacy-settings">
      <div className="site-privacy-settings__intro">
        <span className="studio-kicker">QUICK SETUP</span>
        <h1>Set up your form privacy</h1>
        <p>A few details help visitors understand how their information is used. Use accurate business details and a privacy policy you have reviewed.</p>
      </div>
      {!forms.length ? <div className="studio-empty"><h2>No forms to set up</h2><p>Add a form from the Universal Form Library in Stack Mode, then return here.</p></div> : <>
        {forms.length > 1 && <label className="site-privacy-settings__field site-privacy-settings__form-picker">Form
          <select value={selectedKey} onChange={event => setSelectedKey(event.target.value)}>
            {forms.map(form => <option key={form.formId + "@" + form.formVersion} value={form.formId + "@" + form.formVersion}>{form.title}</option>)}
          </select>
        </label>}
        {selectedForm && <form className="site-privacy-settings__form" onSubmit={save}>
          <div className="site-privacy-settings__form-heading">
            <div><h2>{selectedForm.title}</h2><p>{selectedForm.fields.length} fields covered by this notice</p></div>
            {savedConfig && <span className="site-privacy-settings__saved"><CheckCircle2 size={14}/> Saved · v{savedConfig.noticeVersion}</span>}
          </div>

          <section className="site-privacy-settings__card" aria-labelledby="privacy-business-heading">
            <div className="site-privacy-settings__section-title"><span>1</span><div><h3 id="privacy-business-heading">Your business</h3><p>Who is responsible and how visitors can reach you.</p></div></div>
            <fieldset disabled={loading || saving}>
              <label className="site-privacy-settings__field">Business or responsible entity name
                <input value={formState.entityName} onChange={event => update("entityName", event.target.value)} maxLength={160} required placeholder="Verified business name"/>
              </label>
              <div className="site-privacy-settings__grid">
                <label className="site-privacy-settings__field">Privacy contact email
                  <input type="email" value={formState.contactEmail} onChange={event => update("contactEmail", event.target.value)} required placeholder="name@example.com"/>
                </label>
                <label className="site-privacy-settings__field">Grievance email
                  <input type="email" value={formState.grievanceEmail} onChange={event => update("grievanceEmail", event.target.value)} required placeholder="Can be the same inbox"/>
                </label>
              </div>
              <label className="site-privacy-settings__field">Privacy policy link (HTTPS)
                <input type="url" value={formState.privacyPolicyUrl} onChange={event => update("privacyPolicyUrl", event.target.value)} required placeholder="https://yourwebsite.com/privacy"/>
              </label>
              <label className="site-privacy-settings__field">How can visitors ask about or raise a concern about their data?
                <textarea value={formState.rightsInstructions} onChange={event => update("rightsInstructions", event.target.value)} required maxLength={1000} rows={2} placeholder="Give the real contact route or steps visitors should follow."/>
              </label>
            </fieldset>
          </section>

          <section className="site-privacy-settings__card" aria-labelledby="privacy-purpose-heading">
            <div className="site-privacy-settings__section-title"><span>2</span><div><h3 id="privacy-purpose-heading">Why you collect it</h3><p>Explain the actual reason for collecting these answers.</p></div></div>
            <fieldset disabled={loading || saving}>
              <label className="site-privacy-settings__field">Purpose
                <input value={formState.purposeTitle} onChange={event => update("purposeTitle", event.target.value)} required maxLength={100} placeholder="e.g. Respond to your enquiry"/>
              </label>
              <label className="site-privacy-settings__field">Short explanation
                <textarea value={formState.purposeDescription} onChange={event => update("purposeDescription", event.target.value)} required maxLength={400} rows={2} placeholder="What will your business do with the information?"/>
              </label>
              <label className="site-privacy-settings__field">How has the processing ground been reviewed?
                <select value={formState.processingGround} onChange={event => update("processingGround", event.target.value)} required>
                  <option value="">Choose after review…</option>
                  <option value="consent">Consent — visitors actively agree</option>
                  <option value="other-reviewed">Another ground — reviewed with a qualified adviser</option>
                </select>
              </label>
              {formState.processingGround === "other-reviewed" && <label className="site-privacy-settings__field">Briefly record the review
                <textarea value={formState.otherGroundReviewNote} onChange={event => update("otherGroundReviewNote", event.target.value)} required maxLength={500} rows={2} placeholder="Record who or what guidance was reviewed."/>
              </label>}
              <details className="site-privacy-settings__field-details">
                <summary>See which form fields this covers <ChevronDown size={16}/></summary>
                <div className="site-privacy-settings__field-chips">
                  {selectedForm.fields.map(field => <span key={field.fieldId}>{field.label}{field.required ? " · required" : ""}</span>)}
                </div>
                <small>Every active field is automatically mapped to the purpose above.</small>
              </details>
            </fieldset>
          </section>

          <section className="site-privacy-settings__card" aria-labelledby="privacy-handling-heading">
            <div className="site-privacy-settings__section-title"><span>3</span><div><h3 id="privacy-handling-heading">Who receives it and how long you keep it</h3><p>Only list providers and time periods that are accurate for your business.</p></div></div>
            <fieldset disabled={loading || saving}>
              <label className="site-privacy-settings__field">Recipients and service providers (one per line)
                <textarea value={formState.recipientCategories} onChange={event => update("recipientCategories", event.target.value)} required rows={2} placeholder={"Business owner / authorised staff\nActual hosting or email providers, if used"}/>
              </label>
              <div className="site-privacy-settings__grid site-privacy-settings__retention-grid">
                <label className="site-privacy-settings__field">Keep submissions until
                  <select value={formState.retentionAnchor} onChange={event => update("retentionAnchor", event.target.value)} required>
                    <option value="submitted_at">A set time after submission</option>
                    <option value="closed_at">A set time after the request is closed</option>
                    <option value="last_interaction_at">A set time after the last interaction</option>
                  </select>
                </label>
                <label className="site-privacy-settings__field">Number of days
                  <input type="number" min="1" max="3650" step="1" value={formState.retentionDays} onChange={event => update("retentionDays", event.target.value)} required placeholder="Owner-reviewed days"/>
                </label>
              </div>
              {formState.retentionAnchor !== "submitted_at" && <p className="site-privacy-settings__notice">This start event is recorded, but automatic tracking for closed requests or last interaction is not active yet. Those submissions will not receive an automatic expiry date.</p>}
            </fieldset>
          </section>

          <section className="site-privacy-settings__card site-privacy-settings__approval" aria-labelledby="privacy-review-heading">
            <div className="site-privacy-settings__section-title"><span>✓</span><div><h3 id="privacy-review-heading">Final check</h3><p>Confirm these details before saving.</p></div></div>
            <fieldset disabled={loading || saving}>
              <label className="site-privacy-settings__check"><input type="checkbox" checked={formState.adultAudienceConfirmed} onChange={event => update("adultAudienceConfirmed", event.target.checked)}/> This form is intended for adults only.</label>
              <label className="site-privacy-settings__check"><input type="checkbox" checked={formState.groundsReviewed} onChange={event => update("groundsReviewed", event.target.checked)}/> I have checked that the business details, purpose, processing ground, recipients and retention period are accurate.</label>
              <p className="site-privacy-settings__legal-note">DIMW records the information you provide; it does not choose a legal basis or guarantee compliance. Have the policy and details reviewed by the responsible adult or a qualified legal adviser before publishing.</p>
            </fieldset>
          </section>

          {(externalError || error) && <div className="studio-alert" role="alert">{externalError || error}</div>}
          {notice && <div className="studio-success" role="status">{notice}</div>}
          <div className="site-privacy-settings__actions">
            <button className="studio-secondary" type="button" onClick={onBack} disabled={saving}>Back to preview</button>
            <button className="studio-primary" type="submit" disabled={loading || saving}>{saving ? "Saving…" : <><Save size={16}/> Save privacy setup</>}</button>
            {activeDraft?.siteStatus === "published" && onPublish && <button className="studio-primary" type="button" onClick={onPublish} disabled={loading || saving || dirty || !savedConfig}>Republish with saved notice</button>}
          </div>
        </form>}
      </>}
    </section>
  </main>;
}
