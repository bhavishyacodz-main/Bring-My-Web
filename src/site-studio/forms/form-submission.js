const ALLOWED_MAPPINGS = new Set(["sender_name", "sender_email", "sender_phone", "message"]);

export function buildLegacyEnquiryPayload(definition, values) {
  if (!definition || definition.submission?.adapter !== "legacy-enquiry-v1" || definition.submission?.mode !== "mapped-enquiry") {
    throw new TypeError("This form is not configured for live enquiry submission.");
  }
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new TypeError("Form values must be supplied as an object.");
  }
  const payload = {};
  for (const field of definition.fields || []) {
    if (!field?.mapping || !ALLOWED_MAPPINGS.has(field.mapping)) {
      throw new TypeError("Every live field must map to a supported enquiry field.");
    }
    if (Object.prototype.hasOwnProperty.call(payload, field.mapping)) {
      throw new TypeError("A legacy enquiry field cannot be mapped more than once.");
    }
    const raw = values[field.id];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (field.required && !value) throw new TypeError("Please complete the required field: " + field.label + ".");
    if (field.constraints?.minLength && value.length < field.constraints.minLength) {
      throw new TypeError(field.label + " is too short.");
    }
    if (field.constraints?.maxLength && value.length > field.constraints.maxLength) {
      throw new TypeError(field.label + " is too long.");
    }
    if (field.type === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      throw new TypeError("Please enter a valid email address.");
    }
    payload[field.mapping] = value;
  }
  if (!payload.sender_name || !payload.message) {
    throw new TypeError("A live enquiry form must include a name and message.");
  }
  return {
    sender_name: payload.sender_name,
    sender_email: payload.sender_email || "",
    sender_phone: payload.sender_phone || "",
    message: payload.message
  };
}


const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function normalizeLibraryValue(field, raw) {
  if (raw === null || raw === undefined) return field.type === "rating" || field.type === "number" ? null : "";
  if (field.type === "number" || field.type === "rating") {
    if (raw === "") return null;
    const value = Number(raw);
    if (!Number.isFinite(value) || !Number.isInteger(value)) throw new TypeError(field.label + " must be a whole number.");
    const min = field.validation?.min;
    const max = field.validation?.max;
    if (min !== undefined && value < min || max !== undefined && value > max) {
      throw new TypeError(field.type === "rating" ? "Please select a rating from 1 to 5 stars." : "Please enter a whole number between " + min + " and " + max + ".");
    }
    return value;
  }
  if (field.type === "date") {
    const value = String(raw).trim();
    if (!value) return "";
    const parsedDate = new Date(value + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0,10) !== value) {
      throw new TypeError("Please choose a valid date.");
    }
    if (field.validation?.allowPastDates === false && value < new Date(Date.now() - 86400000).toISOString().slice(0,10)) {
      throw new TypeError("Please choose a valid upcoming date.");
    }
    return value;
  }
  let value = String(raw).replace(CONTROL_CHARS, "").trim();
  if (field.type === "email") {
    value = value.toLowerCase();
    if (value && (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) throw new TypeError("Please enter a valid email address.");
  }
  if (field.type === "phone" && value) {
    const digits = value.replace(/\D/g, "").length;
    if (!/^[+0-9 ()-]+$/.test(value) || digits < 7 || digits > 15) throw new TypeError("Please enter a valid phone number (7–15 digits).");
  }
  if (field.type === "textarea") value = value.replace(/\r\n?/g, "\n");
  if (field.validation?.minLength !== undefined && value.length < field.validation.minLength && (value || field.required)) {
    throw new TypeError(field.label + " must contain at least " + field.validation.minLength + " characters.");
  }
  if (field.validation?.maxLength !== undefined && value.length > field.validation.maxLength) {
    throw new TypeError(field.label + " is too long.");
  }
  if (["select","radio"].includes(field.type) && value && !(field.options || []).some(option => option.value === value)) {
    throw new TypeError("Please choose a valid option for " + field.label + ".");
  }
  return value;
}

function makeSubmissionId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {}
  return "sub_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 12);
}

export function buildUniversalFormSubmission(definition, values) {
  if (!definition || definition.contractVersion !== "1.0.0" || definition.submissionAdapter?.adapterId !== "dimw.unified.submission") {
    throw new TypeError("This form is not configured for the Unified Responses Inbox.");
  }
  if (!values || typeof values !== "object" || Array.isArray(values)) throw new TypeError("Form values must be supplied as an object.");
  const fields = [...(definition.fields || [])].sort((a,b) => a.display.order - b.display.order);
  const known = new Set(fields.map(field => field.fieldId));
  for (const key of Object.keys(values)) if (!known.has(key)) throw new TypeError("The submission contains an unknown field.");
  const answers = fields.map(field => {
    const value = normalizeLibraryValue(field, values[field.fieldId]);
    if (field.required && (value === "" || value === null)) throw new TypeError("Please complete the required field: " + field.label + ".");
    const option = (field.options || []).find(item => item.value === value);
    const displayValue = field.type === "rating" && value !== null ? value + " / 5"
      : field.type === "date" && value ? new Date(value + "T00:00:00").toLocaleDateString() 
      : option?.label || (value === null ? "" : String(value));
    return { fieldId: field.fieldId, fieldType: field.type, labelSnapshot: field.label, value, displayValue };
  });
  const byId = Object.fromEntries(answers.map(answer => [answer.fieldId, answer.value]));
  const contactRule = definition.editingPolicy?.conditionalContactRequirement;
  if (contactRule && !contactRule.atLeastOneOf.some(fieldId => Boolean(byId[fieldId]))) {
    throw new TypeError(contactRule.errorMessage || "Please provide at least one contact method.");
  }
  const route = definition.submissionAdapter.inboxRouting || {};
  return {
    adapterId: "dimw.unified.submission",
    adapterVersion: "1.0.0",
    submissionId: makeSubmissionId(),
    formId: definition.formId,
    formVersion: definition.formVersion,
    formTitleSnapshot: definition.title,
    summary: {
      senderName: route.senderNameFieldId ? String(byId[route.senderNameFieldId] || "") : "",
      senderEmail: route.senderEmailFieldId ? String(byId[route.senderEmailFieldId] || "") : "",
      senderPhone: route.senderPhoneFieldId ? String(byId[route.senderPhoneFieldId] || "") : "",
      subjectLine: route.primarySubjectFieldId ? String(byId[route.primarySubjectFieldId] || "") : ""
    },
    answers
  };
}
