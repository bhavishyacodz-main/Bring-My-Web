import type { Package } from "./package";
export const paletteKeys = [
  "accent",
  "accentText",
  "background",
  "surface",
  "text",
  "muted",
  "border",
] as const;
export type PaletteKey = (typeof paletteKeys)[number];
export type ColorPalette = { name: string; colors: Record<PaletteKey, string> };
const defaults: Record<string, ColorPalette> = {
  ocean: {
    name: "Ocean",
    colors: {
      accent: "#174acc",
      accentText: "#ffffff",
      background: "#f3f7ff",
      surface: "#ffffff",
      text: "#172233",
      muted: "#53647b",
      border: "#cdd8ed",
    },
  },
  forest: {
    name: "Forest",
    colors: {
      accent: "#125c48",
      accentText: "#ffffff",
      background: "#eef8f2",
      surface: "#ffffff",
      text: "#18281f",
      muted: "#4d6858",
      border: "#c9e0d1",
    },
  },
  plum: {
    name: "Plum",
    colors: {
      accent: "#70245b",
      accentText: "#ffffff",
      background: "#faf0f6",
      surface: "#ffffff",
      text: "#301f31",
      muted: "#6b536c",
      border: "#e8cede",
    },
  },
  amber: {
    name: "Amber",
    colors: {
      accent: "#834311",
      accentText: "#ffffff",
      background: "#fff5e8",
      surface: "#ffffff",
      text: "#392719",
      muted: "#705840",
      border: "#ecd8ba",
    },
  },
  slate: {
    name: "Slate",
    colors: {
      accent: "#b9dcff",
      accentText: "#142033",
      background: "#111b2c",
      surface: "#1c293d",
      text: "#f3f7ff",
      muted: "#d0dced",
      border: "#475770",
    },
  },
};
export const fallbackPalettes = Object.values(defaults);
export function paletteOptions(spec: Package): ColorPalette[] {
  return spec.colorPalettes ?? fallbackPalettes;
}
export function selectedPalette(spec: Package): ColorPalette {
  return (
    spec.colorPalettes?.[spec.paletteIndex ?? 0] ??
    defaults[spec.theme] ??
    defaults.ocean
  );
}
export function paletteVariables(spec: Package) {
  const colors = selectedPalette(spec).colors;
  return Object.fromEntries(
    paletteKeys.map((key) => [
      "--" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()),
      colors[key],
    ]),
  );
}
export function choosePalette(spec: Package, index: number): Package {
  if (spec.colorPalettes) return { ...spec, paletteIndex: index };
  const key = Object.keys(defaults)[index];
  // Preserve the four original native theme identifiers. The fifth preset
  // requires tokens and is persisted as an explicit palette collection.
  return key === "slate"
    ? { ...spec, colorPalettes: Object.values(defaults), paletteIndex: index }
    : { ...spec, theme: key };
}
