import { designFor, documentFor } from "../templates/instant/model";
import { birthdayThemes } from "../templates/instant/birthday-model";
import type { SiteDocument } from "../templates/template-types";

export const palettes = {
  ocean: ["#174acc", "#e4edff"],
  forest: ["#125c48", "#e0f5e8"],
  plum: ["#70245b", "#fae8f1"],
  amber: ["#834311", "#fff1d9"],
};
export type Question = {
  label: string;
  type: "text" | "email" | "select" | "date" | "number";
  required: boolean;
  choices?: string[];
};
export type Package = {
  version: 1;
  slug: string;
  name: string;
  description: string;
  base: "birthday-surprise" | "smart-registration" | "digital-invitation";
  labels: string[];
  content: string[];
  theme: string;
  questions?: Question[];
  recipient?: string;
  notes?: { front: string; back: string }[];
  music?: boolean;
  cake?: boolean;
  intro?: boolean;
};
function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw Error(msg);
}
function record(x: unknown, keys: string[]) {
  check(
    x && typeof x === "object" && !Array.isArray(x),
    "Expected a JSON object",
  );
  for (const key of Object.keys(x))
    check(keys.includes(key), "Unsupported field: " + key);
}
function str(x: unknown, max: number, key: string, optional = false) {
  check(
    typeof x === "string" &&
      (optional || x.trim()) &&
      x.length <= max &&
      !/[<>\u0000-\u0008]/.test(x),
    key + " must be plain text, up to " + max + " characters",
  );
}
export function parsePackage(input: unknown): Package {
  const p = input as Package;
  const birthday = p?.base === "birthday-surprise",
    signup = p?.base === "smart-registration";
  record(input, [
    "version",
    "slug",
    "name",
    "description",
    "base",
    "labels",
    "content",
    "theme",
    ...(birthday
      ? ["recipient", "notes", "music", "cake", "intro"]
      : signup
        ? ["questions"]
        : []),
  ]);
  check(
    p.version === 1 && (birthday || signup || p.base === "digital-invitation"),
    "Use version 1 and a supported base",
  );
  check(
    typeof p.slug === "string" && /^[a-z][a-z0-9-]{2,47}$/.test(p.slug),
    "Slug needs 3–48 lowercase letters, numbers or hyphens, starting with a letter",
  );
  str(p.name, 60, "Name");
  str(p.description, 200, "Description");
  check(
    Array.isArray(p.labels) &&
      Array.isArray(p.content) &&
      p.labels.length === 5 &&
      p.content.length === 5,
    "Supply exactly five labels and five content values",
  );
  p.labels.forEach((l) => str(l, 45, "Label"));
  p.content.forEach((v, i) =>
    str(
      v,
      [120, 180, 1600, 1600, 1600][i],
      "Content " + (i + 1),
      i !== 0 && i !== 2,
    ),
  );
  check(
    typeof p.theme === "string" &&
      (birthday
        ? ([...birthdayThemes] as string[])
        : Object.keys(palettes)
      ).includes(p.theme),
    "Unknown theme for this base",
  );
  if (birthday) {
    str(p.recipient, 100, "Recipient");
    for (const b of [p.intro, p.cake, p.music])
      check(
        b === undefined || typeof b === "boolean",
        "Use true or false for switches",
      );
    check(
      p.notes === undefined || (Array.isArray(p.notes) && p.notes.length <= 6),
      "Use up to six notes",
    );
    p.notes?.forEach((n) => {
      record(n, ["front", "back"]);
      str(n.front, 100, "Note front");
      str(n.back, 500, "Note back");
    });
  }
  if (signup) {
    check(
      Array.isArray(p.questions) && p.questions.length <= 5,
      "Supply questions as a list of up to five items",
    );
    const seen = new Set<string>();
    for (const q of p.questions) {
      record(
        q,
        q?.type === "select"
          ? ["type", "required", "label", "choices"]
          : ["type", "required", "label"],
      );
      str(q.label, 36, "Question");
      check(
        !seen.has(q.label.trim().toLowerCase()),
        "Duplicate question: " + q.label,
      );
      seen.add(q.label.trim().toLowerCase());
      check(
        ["text", "email", "select", "date", "number"].includes(q.type) &&
          typeof q.required === "boolean",
        "Invalid question type or required flag",
      );
      if (q.type === "select") {
        check(
          Array.isArray(q.choices) &&
            q.choices.length >= 2 &&
            q.choices.length <= 12,
          "Select needs 2–12 choices",
        );
        q.choices.forEach((c) => str(c, 50, "Choice"));
      }
    }
  }
  return p;
}
export function seed(p: Package): SiteDocument {
  const d = designFor(p.base)!;
  const doc = documentFor({ ...d, sample: p.content }, true);
  doc.metadata.studio = JSON.parse(JSON.stringify(p));
  if (p.base === "birthday-surprise")
    Object.assign(doc.sections[0].props, {
      birthdayTheme: p.theme,
      birthdayRecipient: p.recipient,
      birthdayIntro: p.intro ?? true,
      birthdayCake: p.cake ?? true,
      birthdayMusic: p.music ?? false,
      birthdayNotes: (p.notes ?? []).map((n, i) => ({ ...n, id: "card-" + i })),
      birthdayMemories: [],
      birthdaySubtitle: "",
      birthdayMilestone: "",
    });
  return doc;
}
export function snapshot(doc: SiteDocument, slug: string) {
  try {
    const p = parsePackage(doc.metadata?.studio);
    return p.base === slug ? p : undefined;
  } catch {
    return undefined;
  }
}
