const SHARED_FIELD_TYPES = Object.freeze(["text", "email", "tel", "phone", "textarea", "select", "number", "date", "rating"]);
const SHARED_LAYOUTS = Object.freeze([
  { layoutId: "form.card", layoutVersion: 1 },
  { layoutId: "form.minimal", layoutVersion: 1 }
]);

const REGISTERED_PACKAGE_CAPABILITIES = Object.freeze({
  tpl_dimw_universal_business_v1: Object.freeze({
    rendererRegistered: true,
    publicRendererRegistered: true,
    fieldTypes: SHARED_FIELD_TYPES,
    layouts: SHARED_LAYOUTS,
    themeAdapters: Object.freeze(["dimw-form-theme-v1"]),
    submissionAdapters: Object.freeze(["legacy-enquiry-v1"])
  }),
  tpl_leadflow_digital_agency_v1: Object.freeze({
    rendererRegistered: true,
    publicRendererRegistered: true,
    fieldTypes: SHARED_FIELD_TYPES,
    layouts: SHARED_LAYOUTS,
    themeAdapters: Object.freeze(["dimw-form-theme-v1"]),
    submissionAdapters: Object.freeze(["legacy-enquiry-v1"])
  }),
  tpl_skillbridge_education_v1: Object.freeze({
    rendererRegistered: true,
    publicRendererRegistered: true,
    fieldTypes: SHARED_FIELD_TYPES,
    layouts: SHARED_LAYOUTS,
    themeAdapters: Object.freeze(["dimw-form-theme-v1"]),
    submissionAdapters: Object.freeze(["legacy-enquiry-v1"])
  })
});

export function getUniversalFormRuntimeCapabilities(packageId) {
  return REGISTERED_PACKAGE_CAPABILITIES[packageId] || {
    rendererRegistered: false,
    publicRendererRegistered: false,
    fieldTypes: [],
    layouts: [],
    themeAdapters: [],
    submissionAdapters: []
  };
}
