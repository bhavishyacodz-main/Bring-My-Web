import type { JsonSchema, JsonValue, SiteDocument } from "../template-types";

export const birthdayThemes = ["romantic-rose", "midnight-gold", "pastel-dream", "neon-party"] as const;
export type BirthdayTheme = typeof birthdayThemes[number];
export const birthdayThemeLabels = ["Romantic Rose", "Midnight Gold", "Pastel Dream", "Neon Party"];
export const birthdayLimit = 6;
const text = (maxLength: number): JsonSchema => ({ type: "string", maxLength });
const item = (properties: Record<string, JsonSchema>): JsonSchema => ({
  type: "object", additionalProperties: false, required: Object.keys(properties), properties,
});
export const birthdayProperties: Record<string, JsonSchema> = {
  birthdayTheme: { type: "string", enum: [...birthdayThemes] },
  birthdayRecipient: text(100),
  birthdayMilestone: text(100),
  birthdaySubtitle: text(180),
  birthdayIntro: { type: "boolean" },
  birthdayCake: { type: "boolean" },
  birthdayMusic: { type: "boolean" },
  birthdayMemories: { type: "array", maxItems: birthdayLimit, items: item({ id: text(40), assetId: text(120), caption: text(180) }) },
  birthdayNotes: { type: "array", maxItems: birthdayLimit, items: item({ id: text(40), front: text(100), back: text(500) }) },
};
export type Memory = { id: string; assetId: string; caption: string };
export type Note = { id: string; front: string; back: string };
export function readBirthday(doc: SiteDocument) {
  const p = doc.sections[0]?.props ?? {};
  const str = (name: string) => typeof p[name] === "string" ? p[name] as string : "";
  const theme = birthdayThemes.find(t => t === p.birthdayTheme) ?? birthdayThemes[0];
  return {
    theme, recipient: str("birthdayRecipient"), milestone: str("birthdayMilestone"), subtitle: str("birthdaySubtitle"),
    heading: str("heading"), sender: str("subtitle"), letter: str("body"), legacyMemory: str("details"), wish: str("extra"),
    cover: str("heroImageAssetId"), intro: p.birthdayIntro !== false, cake: p.birthdayCake !== false, music: p.birthdayMusic === true,
    memories: (Array.isArray(p.birthdayMemories) ? p.birthdayMemories : []) as Memory[],
    notes: (Array.isArray(p.birthdayNotes) ? p.birthdayNotes : []) as Note[],
  };
}
export const birthdaySample: Record<string, JsonValue> = {
  birthdayTheme: "romantic-rose", birthdayRecipient: "Ira", birthdayMilestone: "Another trip around the sun",
  birthdaySubtitle: "A little magic, a lot of love, and a day that's all yours.",
  birthdayIntro: true, birthdayCake: true, birthdayMusic: true,
  birthdayMemories: [{ id: "memory-1", assetId: "", caption: "Our rainy afternoon in Jaipur" }, { id: "memory-2", assetId: "", caption: "All the little moments that mean everything" }],
  birthdayNotes: [{ id: "note-1", front: "Why you're amazing", back: "You make the ordinary feel extraordinary." }, { id: "note-2", front: "My wish for you", back: "May you always find a reason to smile." }],
};
