export const groups = {
  personal: "Personal & occasions",
  utility: "Forms & tools",
  business: "Small business",
};
export const topics = {
  celebrations: ["personal", "Birthdays & surprises"],
  invitations: ["personal", "Invitations & RSVP"],
  memories: ["personal", "Letters & memories"],
  profiles: ["personal", "Résumés & biodata"],
  projects: ["personal", "Student projects"],
  registration: ["utility", "Registration & events"],
  feedback: ["utility", "Feedback & surveys"],
  applications: ["utility", "Applications & waitlists"],
  food: ["business", "Food & QR menus"],
  shops: ["business", "Product catalogues"],
  services: ["business", "Services & enquiries"],
  portfolios: ["business", "Portfolios & media kits"],
  education: ["business", "Tuition & coaching"],
} as const;
export type Topic = keyof typeof topics;
export function isTopic(x: unknown): x is Topic {
  return typeof x === "string" && Object.hasOwn(topics, x);
}
export function topicFor(base: string, topic?: Topic, menu = false): Topic {
  if (isTopic(topic)) return topic;
  switch (base) {
    case "birthday-surprise":
      return "celebrations";
    case "digital-invitation":
      return "invitations";
    case "marriage-biodata":
    case "interactive-resume":
      return "profiles";
    case "classlink":
      return "education";
    case "product-catalogue":
      return menu ? "food" : "shops";
    default:
      return "registration";
  }
}
export function topicLabel(t: Topic) {
  return groups[topics[t][0]] + " · " + topics[t][1];
}
export function matchesTopic(t: Topic, category?: string) {
  return !category || category === topics[t][0] || category === t;
}
export function searchDesign(t: Topic, query: string, words: string[]) {
  const haystack = [topicLabel(t), t, ...words]
    .join(" ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
  return query
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
