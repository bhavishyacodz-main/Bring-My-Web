import { isDraftRevisionConflict } from "../drafts/draft-service.js";

const SAFE_UPLOAD_MESSAGES = new Set([
  "Image upload is unavailable.",
  "Image upload is not available in this workspace.",
  "Open a website before uploading images.",
  "Choose a JPG, PNG, WebP or AVIF image.",
  "Images must be 5 MB or smaller."
]);

export function getSimpleEditorErrorMessage(error, fallback, operation = "save") {
  if (isDraftRevisionConflict(error)) {
    return "This website was changed elsewhere. Reopen the draft from My Sites before saving again.";
  }

  if (operation === "upload" && SAFE_UPLOAD_MESSAGES.has(error?.message)) {
    return error.message;
  }

  return fallback;
}
