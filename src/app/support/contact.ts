export const supportEmail = "bringmyweb.hq@gmail.com";

export function supportDraft(topic: string, reference: string, details: string) {
  const subject = "BringMyWeb help — " + topic;
  const body = [reference.trim() && "Website or order reference: " + reference.trim(), details.trim()]
    .filter(Boolean).join("\n\n");
  return { text: subject + "\n\n" + body,
    href: "mailto:" + supportEmail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body) };
}
