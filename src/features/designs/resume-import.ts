import { parsePackage, type Entry } from "./package";
import template from "./resume.json";
type Data = Record<string, unknown>;
function object(v: unknown): Data {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("Expected a Resume Studio JSON export.");
  return v as Data;
}
function clean(v: unknown) {
  if (v == null) return "";
  if (typeof v !== "string") throw Error("Résumé values must be text.");
  return v
    .replaceAll("<", " less than ")
    .replaceAll(">", " greater than ")
    .trim();
}
const join = (...items: unknown[]) =>
  items.map(clean).filter(Boolean).join(" · ");
export function convertResume(input: unknown) {
  const data = object(input),
    person = object(data.personal),
    settings = object(data.settings);
  const sections: { title: string; entries: Entry[] }[] = [];
  function add(key: string, title: string, convert: (v: Data) => Entry) {
    const rows = data[key];
    if (!Array.isArray(rows) || rows.length > 15)
      throw Error("Expected up to 15 entries for " + title);
    if (rows.length)
      sections.push({
        title,
        entries: rows.map((row) => convert(object(row))),
      });
  }
  add("experience", "Experience", (v) => ({
    title: join(v.role, v.company),
    meta: join(v.location, v.dates),
    body: clean(v.bullets),
  }));
  add("education", "Education", (v) => ({
    title: clean(v.degree),
    meta: join(v.institution, v.dates),
    body: clean(v.details),
  }));
  if (settings.showProjects !== false)
    add("projects", "Projects", (v) => ({
      title: clean(v.name),
      meta: clean(v.meta),
      body: clean(v.description),
    }));
  if (settings.showCertifications !== false)
    add("certifications", "Certifications", (v) => ({
      title: clean(v.name),
      meta: clean(v.issuer),
      body: clean(v.year),
    }));
  return parsePackage({
    ...template,
    content: [
      clean(person.fullName),
      clean(person.title),
      clean(data.summary),
      join(person.location, person.portfolio, person.linkedin, person.github),
      clean(data.skills),
    ],
    profile: {
      layout: settings.template,
      accent: settings.accent,
      compact: settings.density === "compact",
      sections,
    },
  });
}
