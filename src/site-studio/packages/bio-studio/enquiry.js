export function buildBioEnquiry(values = {}) {
  const sender_name = String(values.name || "").trim();
  const sender_email = String(values.email || "").trim();
  const sender_phone = String(values.phone || "").trim();
  const message = String(values.message || "").trim();

  if (!sender_name || sender_name.length > 100 || !message || message.length > 4000) {
    throw new Error("Name and message are required.");
  }
  if (!sender_email && !sender_phone) {
    throw new Error("Provide a contact method.");
  }
  if (sender_email && (
    sender_email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender_email)
  )) {
    throw new Error("Invalid email.");
  }
  if (sender_phone) {
    const digits = sender_phone.replace(/\D/g, "");
    const formatted = /^\+?(?:\(\d{1,6}\)|\d+)(?:(?:\s+|[.-]|\s*[.-]\s*|\s*\(\d{1,6}\)\s*)\d+)*$/.test(sender_phone);
    if (!formatted || digits.length < 7 || digits.length > 15) {
      throw new Error("Invalid phone.");
    }
  }

  return { sender_name, sender_email, sender_phone, message };
}
