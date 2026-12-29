import type { SiteDocument } from "../template-types";

export const educationId = "tpl_skillbridge_education_v1";
// ClassLink uses the education package but has its own internal slug namespace.
// The public display name may change without changing this identifier.
export const classLinkPrefix = "classlink-";
export function matchesGalleryDesign(site: { templateId: string; slug: string }, templateId: string) {
  return site.templateId === templateId &&
    (templateId !== educationId || site.slug.startsWith(classLinkPrefix));
}

export const palettes = {
  Forest: "#075748",
  Indigo: "#4338a5",
  Berry: "#92274f",
  Ink: "#192d48",
};
export const example = {
  name: "Northstar Academy",
  title: "Make maths make sense.",
  intro:
    "Small groups, personal feedback and time to ask every question. Find a batch that fits your week.",
  courses: [
    {
      title: "Class 10 · Maths",
      schedule: "Mon, Wed & Fri · 5 pm",
      fee: "₹1,200 / month",
    },
    {
      title: "Class 12 · Maths",
      schedule: "Tue, Thu & Sat · 6 pm",
      fee: "₹1,800 / month",
    },
  ],
  teachers: [] as { name: string; subject: string }[],
  address: "Civil Lines, Jabalpur",
  phone: "",
  layout: "Split",
  palette: "Forest",
  zoom: 100,
  x: 50,
  y: 50,
  alt: "",
  showCourses: true,
  showContact: true,
};
export type Academy = typeof example;

export function readAcademy(document: SiteDocument): Academy | null {
  const a = document.metadata?.classLink as Academy | undefined;
  if (
    !a ||
    typeof a !== "object" ||
    !Object.keys(example).every(
      (key) =>
        typeof a[key as keyof Academy] === typeof example[key as keyof Academy],
    )
  )
    return null;
  if (
    !Object.hasOwn(palettes, a.palette) ||
    !["Stacked", "Split"].includes(a.layout) ||
    a.zoom < 100 ||
    a.zoom > 250 ||
    a.x < 0 ||
    a.x > 100 ||
    a.y < 0 ||
    a.y > 100 ||
    !Array.isArray(a.courses) ||
    !Array.isArray(a.teachers) ||
    a.teachers.length > 20 ||
    !a.teachers.every(
      (t) => t && typeof t.name === "string" && typeof t.subject === "string",
    ) ||
    a.courses.length > 30 ||
    !a.courses.every(
      (c) =>
        c && [c.title, c.schedule, c.fee].every((v) => typeof v === "string"),
    )
  )
    return null;
  return a;
}

export function withAcademy(
  document: SiteDocument,
  data: Academy,
  photo?: string,
): SiteDocument {
  return {
    ...document,
    site: {
      title: data.name.trim() || "Academy",
      description: data.intro.trim(),
    },
    metadata: { ...document.metadata, classLink: data },
    sections: document.sections.map((section) =>
      section.type !== "hero"
        ? section
        : {
            ...section,
            props: {
              ...section.props,
              heroImageAssetId: photo ?? section.props.heroImageAssetId ?? "",
              heroImageAlt: data.alt.trim() || "Classroom",
            },
          },
    ),
  };
}

export function starter(document: SiteDocument, name: string) {
  return withAcademy(document, {
    ...example,
    name,
    title: "Find your next class.",
    intro:
      "Explore our courses and get in touch about fees, timings and admissions.",
    address: "",
    courses: [{ title: "", schedule: "", fee: "" }],
  });
}

export function review(data: Academy, hasImage: boolean) {
  const checks: Array<[string, string, boolean]> = [
    [
      "Content",
      "Add your centre name, headline and introduction",
      !!(data.name.trim() && data.title.trim() && data.intro.trim()),
    ],
    [
      "Courses",
      "Name each course or hide the course list",
      !data.showCourses ||
        (data.courses.length > 0 &&
          data.courses.every((c) => !!c.title.trim())),
    ],
    [
      "Teachers",
      "Name each teacher or remove empty profiles",
      data.teachers.every((t) => !!t.name.trim()),
    ],
    [
      "Contact",
      "Check your phone number or leave it blank",
      !data.showContact ||
        !data.phone.trim() ||
        (/^\+?[\d ()-]+$/.test(data.phone) &&
          /^[0-9]{8,15}$/.test(data.phone.replace(/\D/g, ""))),
    ],
    ["Photo", "Describe your cover photo", !hasImage || !!data.alt.trim()],
  ];
  return checks.filter(([, , ok]) => !ok);
}

// A hidden section should not be sent to the public page's client component.
export function visibleAcademyDocument(
  templateId: string,
  doc: SiteDocument,
): SiteDocument {
  const a = templateId === educationId && readAcademy(doc);
  if (!a) return doc;
  return withAcademy(doc, {
    ...a,
    courses: a.showCourses ? a.courses : [],
    address: a.showContact ? a.address : "",
    phone: a.showContact ? a.phone : "",
  });
}
