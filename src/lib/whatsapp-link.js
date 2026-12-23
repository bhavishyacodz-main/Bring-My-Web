export function whatsappLink(value, product) {
  const raw = String(value || "").trim();
  let digits = raw.replace(/[\\s()+.-]/g, "");
  if (!raw.startsWith("+") && /^[6-9][0-9]{9}$/.test(digits)) digits = "91" + digits;
  if (!/^[1-9][0-9]{7,14}$/.test(digits)) return "";

  const message = product
    ? "Hi! I'm interested in " + String(product.title || "this product") + (product.price ? " (" + product.price + ")" : "") + ". Is it available?"
    : "Hi! I'd like to know more about your business.";
  return "https://wa.me/" + digits + "?text=" + encodeURIComponent(message);
}
