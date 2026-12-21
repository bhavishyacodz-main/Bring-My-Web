// Only explicit step navigation moves focus; draft edits do not.
export function focusGuidedStep(heading, previousStep, step) {
  if (previousStep === step || !heading?.isConnected) return false;
  heading.focus();
  return true;
}
