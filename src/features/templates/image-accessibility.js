export function imagePlaceholderLabel(label, alt) {
  const prompt = typeof label === "string" && label.trim() ? label.trim() : "Image";
  const description = typeof alt === "string" ? alt.trim() : "";
  return description ? prompt + " placeholder for " + description : prompt + " placeholder";
}
