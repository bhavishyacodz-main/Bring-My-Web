const FORM_SECTION_TYPE = "universal_form";

function add(issues, code, message) {
  issues.push({ code, message });
}

export function evaluateUniversalFormCompatibility({ form, layoutId, layoutVersion, manifest, runtime = {} } = {}) {
  const issues = [];
  if (!form || typeof form !== "object") {
    add(issues, "form_missing", "The requested form definition is unavailable.");
    return { status: "incompatible", compatible: false, previewOnly: false, issues };
  }
  if (form.contractVersion === "1.0.0") {
    const section = Array.isArray(manifest?.sections) ? manifest.sections.find((item) => item?.type === FORM_SECTION_TYPE) : null;
    if (!section) add(issues, "template_form_section_missing", "This template has not registered the universal_form section.");
    else if (section.singleton !== false) add(issues, "template_form_section_not_repeatable", "The template must explicitly allow multiple universal form instances.");
    if (runtime.rendererRegistered !== true) add(issues, "template_renderer_missing", "The template renderer has not registered the shared form renderer.");
    if (runtime.publicRendererRegistered !== true) add(issues, "public_renderer_missing", "The public renderer has not registered the shared form renderer.");
    const supported = new Set(runtime.fieldTypes || []);
    for (const field of form.fields || []) if (!supported.has(field.type)) add(issues, "field_renderer_missing", "A required field renderer is unavailable: " + field.type + ".");
    const blocked = issues.some((item) => ["template_form_section_missing","template_form_section_not_repeatable","template_renderer_missing","public_renderer_missing","field_renderer_missing"].includes(item.code));
    if (blocked) return { status: "incompatible", compatible: false, previewOnly: false, issues };
    add(issues, "structured_submission_pending", "The secure structured-response endpoint and owner inbox are not connected yet; this form can be previewed and inserted but is not live for public submissions.");
    return { status: "previewOnly", compatible: true, previewOnly: true, issues };
  }

  const section = Array.isArray(manifest?.sections)
    ? manifest.sections.find((item) => item?.type === FORM_SECTION_TYPE)
    : null;
  if (!section) add(issues, "template_form_section_missing", "This template has not registered the universal_form section.");
  else if (section.singleton !== false) add(issues, "template_form_section_not_repeatable", "The template must explicitly allow multiple universal form instances.");

  if (runtime.rendererRegistered !== true) add(issues, "template_renderer_missing", "The template renderer has not registered the shared form renderer.");
  if (runtime.publicRendererRegistered !== true) add(issues, "public_renderer_missing", "The public renderer has not registered the shared form renderer.");

  const layout = (form.layouts || []).find((item) => item.layoutId === layoutId && item.layoutVersion === layoutVersion);
  if (!layout) add(issues, "layout_unavailable", "The selected layout version is not part of this form definition.");
  else if (runtime.layouts && !runtime.layouts.some((item) => item.layoutId === layoutId && item.layoutVersion === layoutVersion)) {
    add(issues, "layout_renderer_missing", "The selected layout renderer is not registered.");
  }

  const supportedFields = new Set(runtime.fieldTypes || []);
  for (const fieldType of form.requirements?.fieldTypes || []) {
    if (!supportedFields.has(fieldType)) add(issues, "field_renderer_missing", "A required field renderer is unavailable: " + fieldType + ".");
  }

  const themeAdapters = new Set(runtime.themeAdapters || []);
  if (!themeAdapters.has(form.requirements?.themeAdapter)) add(issues, "theme_adapter_missing", "The template theme adapter required by this form is unavailable.");

  const issuesPreventingRendering = issues.some((item) => [
    "form_missing", "template_form_section_missing", "template_form_section_not_repeatable",
    "template_renderer_missing", "public_renderer_missing", "layout_unavailable",
    "layout_renderer_missing", "field_renderer_missing", "theme_adapter_missing"
  ].includes(item.code));
  if (issuesPreventingRendering) return { status: "incompatible", compatible: false, previewOnly: false, issues };

  const submissionAdapter = form.submission?.adapter;
  const adapterAvailable = (runtime.submissionAdapters || []).includes(submissionAdapter);
  const previewOnly = form.submission?.mode !== "mapped-enquiry" || !adapterAvailable;
  if (form.submission?.mode === "mapped-enquiry" && !adapterAvailable) {
    add(issues, "submission_adapter_missing", "The form can be previewed, but its live submission adapter is unavailable.");
  }
  if (form.tier === "premium" || layout?.tier === "premium") {
    add(issues, "premium_entitlement_unverified", "Premium access is catalogue metadata only until server-authoritative entitlement is implemented.");
  }
  return {
    status: previewOnly ? "previewOnly" : "compatible",
    compatible: !previewOnly,
    previewOnly,
    issues
  };
}
