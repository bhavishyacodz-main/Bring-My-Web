import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  applyGuidedAnswer,
  applyGuidedPalette,
  resetGuidedPalette,
  guidedAnswerValid,
  guidedCurrentPalette,
  guidedPalettes,
  guidedQuestions,
  finishGuidedSetup,
  shouldStartGuided,
} from "../src/site-studio/editor/guided-studio.js";
import { validateSiteDocument } from "../src/site-studio/schema/validate-site-document.js";
import { validateOriginalEditorDraft } from "../src/features/templates/original-editor-validation";
import { validateTemplateDocument } from "../src/features/templates/validate-template-document";
import { getTemplatePackage } from "../src/features/templates/template-registry";
import type { SiteDocument } from "../src/features/templates/template-types";
import { getSmartStartSteps } from "../src/site-studio/editor/smart-start.js";
import { normalizeWebsitePalette } from "../src/site-studio/packages/website-appearance.js";
import { publishReview } from "../src/site-studio/editor/flow-publishing.js";
import { contentShortcuts, updateFlowBrand } from "../src/site-studio/editor/flow-content.js";
import { createUniversalSimpleEditingManifest } from "../src/site-studio/editor/simple-editor-manifest-adapter.js";
import { readFlowContext, writeFlowContext } from "../src/site-studio/editor/flow-reliability.js";

function linearChannel(value: number) { const channel = value / 255; return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4; }
function colorLuminance(hex: string) { const channels = hex.match(/[0-9a-f]{2}/gi)?.map((part) => linearChannel(Number.parseInt(part, 16)) ?? 0) ?? []; return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!; }
function contrastRatio(first: string, second: string) { const [lighter, darker] = [colorLuminance(first), colorLuminance(second)].sort((a, b) => b - a); return (lighter! + 0.05) / (darker! + 0.05); }

const cases = [
  { id: "bio-studio", packageId: "tpl_biostudio_v1", contact: "+919876543210", name: "North Star Studio" },
  { id: "skillbridge-education", packageId: "tpl_skillbridge_education_v1", contact: "+919876543210", name: "North Star Academy" },
  { id: "rent-anything-auto", packageId: "tpl_rentanything_auto_v1", contact: "", name: "North Star Rentals" },
  { id: "gym-membership-manager", packageId: "tpl_gym_membership_manager_v1", contact: "+919876543210", name: "North Star Fitness" },
] as const;

describe("Guided Studio customer setup", () => {
  it.each(cases)("provides the correct setup questions and palettes for $id", ({ id, packageId }) => {
    const template = getTemplatePackage(id)!;
    const manifest = { ...template.schema, packageId: template.manifest.id, name: template.manifest.name };
    const questions = guidedQuestions(packageId, structuredClone(template.defaultDocument), manifest);

    expect(questions.map((question) => question.id)).toEqual(id === "rent-anything-auto" ? ["name", "city", "pickup", "policy"] : ["name", "story", "contact"]);
    expect(questions[0]!.title).toContain(id === "bio-studio" ? "business" : id === "rent-anything-auto" ? "rental business" : id === "gym-membership-manager" ? "business" : "academy");
    if (id !== "rent-anything-auto") expect(questions[2]!.key).toBe(id === "bio-studio" || id === "gym-membership-manager" ? "whatsapp" : "phone");
    else expect(questions[2]!.key).toBe("pickupPoint");
    const palettes = guidedPalettes(packageId);
    expect(palettes).toHaveLength(packageId === "tpl_gym_membership_manager_v1" ? 15 : 3);
    for (const palette of palettes) {
      expect(palette.label).not.toBe("");
      expect(palette.category === "light" || palette.category === "dark").toBe(true);
      for (const token of ["background", "surface", "foreground", "muted", "accent", "accentText", "border", "hover", "focus", "focus"]) {
        expect(palette[token as keyof typeof palette]).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(palette.status).toEqual({ success: "#15803d", warning: "#a16207", error: "#b91c1c" });
      expect(contrastRatio(palette.accentText, palette.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.accentText, palette.hover)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(cases)("can finish guided setup and save every palette for $id", ({ id, packageId, name, contact }) => {
    const template = getTemplatePackage(id)!;
    const manifest = { ...template.schema, packageId: template.manifest.id, name: template.manifest.name };
    let document = structuredClone(template.defaultDocument);
    const answers: Record<string, string> = { name, contact, story: "Train with our supportive team", city: "Jabalpur", pickup: "Main station", policy: "Contact us for booking details" };
    expect(validateSiteDocument(document, manifest)).toEqual([]);
    for (const question of guidedQuestions(packageId, document, manifest)) {
      expect(guidedAnswerValid(packageId, question, answers[question.id])).toBe(true);
      document = applyGuidedAnswer(packageId, document, manifest, question.id, answers[question.id]);
      expect(validateSiteDocument(document, manifest)).toEqual([]);
    }
    for (const palette of guidedPalettes(packageId)) {
      const updated = applyGuidedPalette(packageId, document, palette.id);
      expect(validateSiteDocument(updated, manifest)).toEqual([]);
      expect(validateTemplateDocument(updated, template).valid).toBe(true);
      expect(validateOriginalEditorDraft(updated, manifest, template)).toEqual([]);
    }
  });

  it("rejects multi-select on a non-array field instead of weakening the schema contract", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const manifest = structuredClone(template.schema);
    const hero = manifest.sections.find((section) => section.type === "hero")!;
    const field = hero.editor!.find((item) => item.id === "service_chip_ids")!;
    field.path = "props.headline";
    expect(validateSiteDocument(template.defaultDocument, manifest)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "multi_select_string_array_required" }),
    ]));
  });

  it("provides fifteen distinct, complete Gym palettes and persists every token", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const document = structuredClone(template.defaultDocument);
    type GymPalette = {
      id: string;
      label: string;
      background: string;
      foreground: string;
      accent: string;
      surface: string;
      muted: string;
      accentText: string;
      border: string;
      hover: string;
      focus: string;
      category: "light" | "dark";
      recommended: boolean;
      status: { success: string; warning: string; error: string };
    };
    const palettes = guidedPalettes(template.manifest.id) as unknown as GymPalette[];
    expect(guidedCurrentPalette(template.manifest.id, document)).toBe("midnight");
    expect(palettes).toHaveLength(15);
    expect(palettes.filter((palette) => palette.category === "light")).toHaveLength(5);
    expect(palettes.filter((palette) => palette.category === "dark")).toHaveLength(10);
    expect(palettes.slice(0, 5).every((palette) => palette.recommended)).toBe(true);
    expect(palettes.slice(5).every((palette) => !palette.recommended)).toBe(true);
    expect(new Set(palettes.map((palette) => palette.id)).size).toBe(15);
    for (const palette of palettes) {
      for (const color of [palette.background, palette.foreground, palette.accent, palette.surface, palette.muted, palette.accentText, palette.border, palette.hover]) {
        expect(color).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(palette.category).toBe(colorLuminance(palette.background) > 0.42 ? "light" : "dark");
      expect(contrastRatio(palette.foreground, palette.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.muted, palette.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.accent, palette.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.accent, palette.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.foreground, palette.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.muted, palette.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.accentText, palette.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.accentText, palette.hover)).toBeGreaterThanOrEqual(4.5);
      expect(palette.status).toEqual({ success: "#15803d", warning: "#a16207", error: "#b91c1c" });
      const updated = applyGuidedPalette(template.manifest.id, document, palette.id);
      expect(updated.metadata.themeTokens).toMatchObject({
        "gym.palette": palette.id,
        "gym.background": palette.background,
        "gym.foreground": palette.foreground,
        "gym.accent": palette.accent,
        "gym.surface": palette.surface,
        "gym.muted": palette.muted,
        "gym.accentText": palette.accentText,
        "gym.border": palette.border,
        "gym.accentHover": palette.hover,
        "gym.focus": palette.focus,
      });
      expect(guidedCurrentPalette(template.manifest.id, updated)).toBe(palette.id);
    }
  });

  it.each(cases)("validates and applies customer answers for $id", ({ id, packageId, contact, name }) => {
    const template = getTemplatePackage(id)!;
    const manifest = { ...template.schema, packageId: template.manifest.id, name: template.manifest.name };
    const document = structuredClone(template.defaultDocument);
    const questions = guidedQuestions(packageId, document, manifest);
    const contactQuestion = questions.find((question) => question.id === (id === "rent-anything-auto" ? "pickup" : "contact"))!;

    expect(guidedAnswerValid(packageId, contactQuestion, "")).toBe(false);
    expect(guidedAnswerValid(packageId, contactQuestion, id === "rent-anything-auto" ? "Railway Station" : contact)).toBe(true);

    const updated = applyGuidedAnswer(packageId, document, manifest, "name", name);
    expect(updated).not.toBe(document);
    expect(guidedQuestions(packageId, updated, manifest)[0]!.value).toBe(name);
    expect(updated.site.title).toBe(name);
  });

  it.each(cases)("applies a supported visual palette for $id", ({ id, packageId }) => {
    const template = getTemplatePackage(id)!;
    const document = structuredClone(template.defaultDocument);
    const palette = guidedPalettes(packageId)[1]!;
    expect(guidedPalettes(packageId).some((item) => item.id === guidedCurrentPalette(packageId, document))).toBe(true);

    const updated = applyGuidedPalette(packageId, document, palette.id);
    expect(guidedCurrentPalette(packageId, updated)).toBe(palette.id);

    expect(updated).not.toBe(document);
    expect(JSON.stringify(updated.metadata)).toContain(palette.id);
    if (id === "rent-anything-auto") expect(updated.sections.find((section: SiteDocument["sections"][number]) => section.type === "identity")?.props.palette).toBe(palette.id);
  });
});


it.each(cases)("keeps website metadata in sync when the business name changes for $id", ({ id, packageId, name }) => {
  const template = getTemplatePackage(id)!;
  const document = structuredClone(template.defaultDocument);
  const updated = updateFlowBrand(packageId, document, name);
  expect(updated.site.title).toBe(name);
  const sectionType = id === "rent-anything-auto" ? "identity" : "header";
  const field = id === "rent-anything-auto" ? "businessName" : "brandName";
  expect(updated.sections.find((section: SiteDocument["sections"][number]) => section.type === sectionType)?.props[field]).toBe(name);
});



  it.each(["bio-studio", "skillbridge-education", "gym-membership-manager"])("provides six actionable business setup tasks for %s", (templateId) => {
    const template = getTemplatePackage(templateId)!;
    const steps = getSmartStartSteps(template.manifest.id, structuredClone(template.defaultDocument), template.schema.sections);
    expect(steps).toHaveLength(templateId === "bio-studio" ? 5 : 6);
    expect(steps.map((step) => step.id)).toContain("story");
    expect(steps.map((step) => step.id)).toContain("image");
    expect(steps.map((step) => step.id)).toContain("contact");
    if (templateId === "gym-membership-manager") {
      expect(steps.map((step) => step.id)).toEqual(["brand", "story", "products", "services", "image", "contact"]);
    }
    if (templateId === "skillbridge-education") {
      expect(steps.map((step) => step.id)).toEqual(["brand", "story", "services", "pricing", "image", "contact"]);
    }
  });

  it("starts the shared guided setup for an untouched Gym starter", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const manifest = { ...template.schema, packageId: template.manifest.id, name: template.manifest.name };
    expect(guidedQuestions(template.manifest.id, structuredClone(template.defaultDocument), manifest)).toHaveLength(3);
    expect(shouldStartGuided(template.manifest.id, structuredClone(template.defaultDocument), manifest)).toBe(true);
    expect(getSmartStartSteps(template.manifest.id, structuredClone(template.defaultDocument), manifest.sections).map((step) => step.id)).toEqual(["brand", "story", "products", "services", "image", "contact"]);
  });

  it("marks Gym membership setup complete only when an active database plan exists", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const document = structuredClone(template.defaultDocument);
    const steps = getSmartStartSteps(template.manifest.id, document, template.schema.sections, {
      membershipPlans: [{ id: "plan-1", name: "Monthly", duration_months: 1, price_inr: 999 }],
    });
    expect(steps.find((step) => step.id === "products")?.complete).toBe(true);
    const review = publishReview({
      packageId: template.manifest.id,
      document,
      definitions: template.schema.sections,
      membershipPlans: [{ id: "plan-1", name: "Monthly", duration_months: 1, price_inr: 999 }],
    });
    expect(review.suggestions.map((item) => item.id)).not.toContain("products");
  });

  it("exposes Gym Manager fields through shared content shortcuts", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const editing = createUniversalSimpleEditingManifest(template.schema, template.defaultDocument);
    const shortcuts = contentShortcuts(template.manifest.id, template.defaultDocument, editing.sections);
    expect(shortcuts.map((entry) => entry.label)).toEqual([
      "Gym name", "Main headline", "Introduction", "WhatsApp number", "Footer text",
    ]);
    expect(shortcuts.every((entry) => Boolean(entry.sectionId && entry.fieldId))).toBe(true);
  });

  it("reapplies a rental palette when the document palette differs from stale metadata", () => {
    const template = getTemplatePackage("rent-anything-auto")!;
    const document = structuredClone(template.defaultDocument);
    const sunset = applyGuidedPalette(template.manifest.id, document, "Sunset");
    const editedAway = {
      ...sunset,
      sections: sunset.sections.map((section: SiteDocument["sections"][number]) =>
        section.type === "identity" ? { ...section, props: { ...section.props, palette: "Orchid" } } : section
      ),
    };
    expect((editedAway.metadata.theme as Record<string, unknown> | undefined)?.preset).toBe("Sunset");
    expect(guidedCurrentPalette(template.manifest.id, editedAway)).toBe("Orchid");
    const restored = applyGuidedPalette(template.manifest.id, editedAway, "Sunset");
    expect(guidedCurrentPalette(template.manifest.id, restored)).toBe("Sunset");
    expect(restored.sections.find((section: SiteDocument["sections"][number]) => section.type === "identity")?.props.palette).toBe("Sunset");
  });

  it("exposes rental-specific Content shortcuts for all editable public business details", () => {
    const template = getTemplatePackage("rent-anything-auto")!;
    const editing = createUniversalSimpleEditingManifest(template.schema, template.defaultDocument);
    const shortcuts = contentShortcuts(template.manifest.id, template.defaultDocument, editing.sections);
    expect(shortcuts.map((entry) => entry.label)).toEqual([
      "Business name", "Operating city", "Main headline", "Introduction", "Pickup location", "Booking instructions",
    ]);
    expect(shortcuts.every((entry) => Boolean(entry.sectionId && entry.fieldId))).toBe(true);
  });

  it("does not require a deliberately hidden rental guide in Smart Start", () => {
    const template = getTemplatePackage("rent-anything-auto")!;
    const document = structuredClone(template.defaultDocument);
    const hidden = {
      ...document,
      sections: document.sections.map((section: SiteDocument["sections"][number]) =>
        section.type === "guide" ? { ...section, enabled: false } : section
      ),
    };
    expect(getSmartStartSteps(template.manifest.id, hidden, template.schema.sections).map((step) => step.id))
      .toEqual(["brand", "city", "pickup"]);
    const manifest = { ...template.schema, packageId: template.manifest.id, name: template.manifest.name };
    expect(shouldStartGuided(template.manifest.id, hidden, manifest)).toBe(true);
  });

describe("RentAnything Smart Start", () => {
  it("tracks the rental identity, operating city, pickup point and customer instructions", () => {
    const template = getTemplatePackage("rent-anything-auto")!;
    const manifest = { ...template.schema, packageId: template.manifest.id, name: template.manifest.name };
    const document = structuredClone(template.defaultDocument);
    expect(shouldStartGuided(template.manifest.id, document, manifest)).toBe(true);
    expect(getSmartStartSteps(template.manifest.id, document, manifest.sections).map((step) => step.id))
      .toEqual(["brand", "city", "pickup", "policy"]);
    const updated = applyGuidedAnswer(template.manifest.id, document, manifest, "pickup", "Railway Station");
    const steps = getSmartStartSteps(template.manifest.id, updated, manifest.sections);
    expect(steps.find((step) => step.id === "pickup")?.complete).toBe(true);
  });
});

it("includes Gym setup gaps in the publishing review", () => {
  const template = getTemplatePackage("gym-membership-manager")!;
  const document = structuredClone(template.defaultDocument);
  const review = publishReview({
    packageId: template.manifest.id,
    document,
    definitions: template.schema.sections,
  });
  expect(review.suggestions.map((item) => item.id)).toEqual(["brand", "story", "products", "services", "image", "contact"]);
  expect(review.canContinue).toBe(true);
});

it("includes rental setup gaps in the publishing review", () => {
  const template = getTemplatePackage("rent-anything-auto")!;
  const document = structuredClone(template.defaultDocument);
  const review = publishReview({
    packageId: template.manifest.id,
    document,
    definitions: template.schema.sections,
  });
  expect(review.suggestions.map((item) => item.id)).toEqual(["brand", "city", "pickup", "policy"]);
  expect(review.canContinue).toBe(true);
});


describe("returning editor context", () => {
  it.each(cases)("restores the last editor device, section and scroll position for $id", ({ id }) => {
    const template = getTemplatePackage(id)!;
    const document = structuredClone(template.defaultDocument);
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    };
    const section = document.sections[0]!.type;
    expect(writeFlowContext(storage, "returning-" + id, {
      device: "mobile",
      section,
      panel: "",
      scroll: 420,
    }, document)).toBe(true);
    expect(readFlowContext(storage, "returning-" + id, document)).toEqual({
      device: "mobile",
      section,
      panel: "",
      scroll: 420,
    });
  });
});


describe("guided setup exit", () => {
  it.each([
    { dirty: true, invalid: true, saved: false, calls: 0 },
    { dirty: true, invalid: false, saved: true, calls: 1 },
    { dirty: true, invalid: false, saved: false, calls: 1 },
    { dirty: false, invalid: false, saved: false, calls: 0 },
  ])("opens the editor even when the draft is invalid, offline or unsaved: %j", async ({ dirty, invalid, saved, calls }) => {
    const save = vi.fn(async () => saved);
    const openEditor = vi.fn();
    await finishGuidedSetup({ dirty, invalid, save, openEditor });
    expect(save).toHaveBeenCalledTimes(calls);
    expect(openEditor).toHaveBeenCalledOnce();
  });
});


describe("Smart Start saved-content accuracy", () => {
  it("marks a valid but changed Gym name as unsaved even when both versions are complete", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const savedDocument = structuredClone(template.defaultDocument);
    const draftDocument = structuredClone(savedDocument);
    savedDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "header")!.props.brandName = "North Star Fitness";
    draftDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "header")!.props.brandName = "North Star Fitness Club";
    const steps = getSmartStartSteps(template.manifest.id, draftDocument, template.schema.sections, { savedDocument });
    expect(steps.find((step) => step.id === "brand")).toMatchObject({
      complete: true, draftComplete: true, savedComplete: true, status: "unsaved",
    });
  });

  it("shows save failure for modified completed task content", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const savedDocument = structuredClone(template.defaultDocument);
    const draftDocument = structuredClone(savedDocument);
    savedDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "header")!.props.brandName = "North Star Fitness";
    draftDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "header")!.props.brandName = "North Star Fitness Club";
    const steps = getSmartStartSteps(template.manifest.id, draftDocument, template.schema.sections, { savedDocument, saveFailed: true });
    expect(steps.find((step) => step.id === "brand")?.status).toBe("error");
  });

  it("compares checklist and publishing readiness with the same saved document and asset URLs", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const document = structuredClone(template.defaultDocument);
    const savedDocument = structuredClone(document);
    const review = publishReview({
      packageId: template.manifest.id, document, savedDocument,
      definitions: template.schema.sections, assetUrls: {}, saveFailed: false,
    });
    expect(review.suggestions.map((item) => item.id)).toContain("image");
  });
});


describe("website appearance safety and Gym rendering", () => {
  it("preserves customized BioStudio and SkillBridge colour overrides", () => {
    for (const id of ["bio-studio", "skillbridge-education"] as const) {
      const template = getTemplatePackage(id)!;
      const document = structuredClone(template.defaultDocument);
      document.metadata.theme = { ...((document.metadata.theme as Record<string, unknown> | null) ?? {}), preset: "customer-custom", overrides: { accent: "#123456", surface: "#abcdef" } };
      expect(guidedCurrentPalette(template.manifest.id, document)).toBe("customer-custom");
      const palette = guidedPalettes(template.manifest.id)[1]!;
      const updated = applyGuidedPalette(template.manifest.id, document, palette.id);
      expect((updated.metadata.theme as Record<string, unknown>)?.overrides).toEqual({ accent: "#123456", surface: "#abcdef" });
      expect(guidedCurrentPalette(template.manifest.id, updated)).toBe(palette.id);
    }
  });


  it("resets BioStudio and SkillBridge colours explicitly, including custom overrides", () => {
    for (const id of ["bio-studio", "skillbridge-education"] as const) {
      const template = getTemplatePackage(id)!;
      const document = structuredClone(template.defaultDocument);
      document.metadata.theme = { ...((document.metadata.theme as Record<string, unknown> | null) ?? {}), preset: "custom", overrides: { accent: "#123456", surface: "#abcdef" } };
      const reset = resetGuidedPalette(template.manifest.id, document);
      expect((reset.metadata.theme as Record<string, unknown>)?.preset).toBe(id === "bio-studio" ? "rose" : "academy");
      expect((reset.metadata.theme as Record<string, unknown>)?.overrides).toEqual({});
    }
  });

  it("resets every supported template to its own default palette", () => {
    for (const id of ["bio-studio", "skillbridge-education", "gym-membership-manager", "rent-anything-auto"] as const) {
      const template = getTemplatePackage(id)!;
      const document = structuredClone(template.defaultDocument);
      const reset = resetGuidedPalette(template.manifest.id, document);
      expect(guidedCurrentPalette(template.manifest.id, reset)).toBe(
        id === "bio-studio" ? "rose" : id === "skillbridge-education" ? "academy" : id === "gym-membership-manager" ? "midnight" : "River"
      );
    }
  });

  it("rejects invalid palette tokens before they can be saved into a website document", () => {
    expect(() => normalizeWebsitePalette("bad", "Invalid palette", {
      background: "#nothex",
      surface: "#ffffff",
      foreground: "#172033",
      muted: "#526176",
      accent: "#2563eb",
      border: "#d5dce7",
    })).toThrow("invalid background colour token");
  });

  it("reports an unsupported stored Gym palette instead of claiming Midnight is selected", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const document = structuredClone(template.defaultDocument);
    document.metadata.themeTokens = { ...((document.metadata.themeTokens as Record<string, unknown> | null) ?? {}), "gym.palette": "retired-palette" };
    expect(guidedCurrentPalette(template.manifest.id, document)).toBe("retired-palette");
  });

  it("rejects unsupported palettes with a clear error", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    expect(() => applyGuidedPalette(template.manifest.id, template.defaultDocument, "not-a-real-palette"))
      .toThrow("This colour palette is not available");
  });

  it("reconciles the rental identity palette with legacy metadata", () => {
    const template = getTemplatePackage("rent-anything-auto")!;
    const document = structuredClone(template.defaultDocument);
    const current = guidedCurrentPalette(template.manifest.id, document);
    document.metadata.theme = { ...((document.metadata.theme as Record<string, unknown> | null) ?? {}), preset: "legacy-mismatch" };
    const updated = applyGuidedPalette(template.manifest.id, document, current);
    expect((updated.metadata.theme as Record<string, unknown>)?.preset).toBe(current);
    expect(updated.sections.find((section: SiteDocument["sections"][number]) => section.type === "identity")?.props.palette).toBe(current);
  });

  it("keeps palette reset, cancellation and preview recovery explicit", () => {
    const guided = readFileSync(join(process.cwd(), "src/site-studio/editor/GuidedStudio.jsx"), "utf8");
    const editor = readFileSync(join(process.cwd(), "src/site-studio/editor/EasyEditingTemplateEditor.jsx"), "utf8");
    expect(guided).toContain("Reset to default colours");
    expect(guided).not.toContain("Save draft");
    expect(guided).toContain("Reload preview");
    expect(guided).toContain("Open full-screen preview");
    expect(guided).toContain("[previewFullscreen,setPreviewFullscreen]=useState(false)");
    expect(guided).toContain("TEMPLATE_PREVIEW_DEVICE_WIDTHS");
    expect(guided).toContain("TEMPLATE_PREVIEW_AUTO_MOBILE_BREAKPOINT");
    expect(guided).toContain("setPreviewFullscreen(false)");
    expect(guided).toContain('data-theme="customer"');
    expect(guided).toContain('typeof ResizeObserver==="function"');
    expect(guided).toContain("Preview styles did not finish loading");
    expect(guided).toContain("previewAttachSequence=useRef(0)");
    expect(guided).toContain("previewManualScroll.current");
    expect(editor).toContain("onResetPalette");
    expect(editor).toContain("The saved colour palette is not in this template’s current catalogue.");
    expect(editor).toContain("resetGuidedPalette(manifest.packageId,current)");
    expect(editor).toContain("designPaletteBeforeOpenRef.current=document");
    expect(editor).toContain("if(previous)setDocument(previous)");
    const guidedCss = readFileSync(join(process.cwd(), "src/site-studio/editor/guided-editing-renovation.css"), "utf8");
    const previewConfig = readFileSync(join(process.cwd(), "src/features/templates/template-preview-config.ts"), "utf8");
    expect(previewConfig).toContain("desktop: 1200");
    expect(previewConfig).toContain("mobile: 390");
    expect(guidedCss).toContain(".guided-preview.is-fullscreen");
  });

  it("uses saved Gym website tokens for renderer buttons and accessible interaction states", () => {
    const css = readFileSync(join(process.cwd(), "src/features/templates/packages/gym-membership-manager/v1/styles.css"), "utf8");
    const renderer = readFileSync(join(process.cwd(), "src/features/templates/packages/gym-membership-manager/v1/Template.jsx"), "utf8");
    expect(renderer).toContain('"--gym-border":safeThemeColor(themeTokens["gym.border"]');
    expect(renderer).toContain('"--gym-success":"#15803d"');
    expect(renderer).toContain('"--gym-accent-hover":safeThemeColor(themeTokens["gym.accentHover"]');
    expect(renderer).toContain('"--gym-focus":safeThemeColor(themeTokens["gym.focus"]');
    expect(renderer).toContain('safeThemeColor(themeTokens["gym.accentHover"],safeThemeColor(themeTokens["gym.accent"],"#d9f43b"))');
    expect(css).toContain(".gym-public-nav-cta,.gym-public-button,.gym-public-enquiry button,.gym-public-plan-grid .featured a{background:var(--gym-orange);color:var(--gym-accent-text)");
    expect(css).toContain(".gym-public-tags button.active,.gym-public-tags button[aria-pressed=\"true\"]");
    expect(css).toContain(".gym-public :is(a,button,input,textarea,select):focus-visible");
    expect(css).toContain("outline:3px solid var(--gym-focus)");
    expect(css).toContain("var(--gym-accent-hover)");
    expect(css).toContain(".gym-public-plan-grid article.featured");
    expect(css).toContain(".gym-public-video-dialog{border-color:var(--gym-border);background:var(--gym-card)}");
    expect(css).toContain(".gym-public :is(button,a):disabled");
    expect(css).toContain(".gym-public-enquiry [role=\"alert\"]{color:var(--gym-danger)}");
    expect(renderer).not.toContain("document.documentElement.dataset.theme");
    expect(css).not.toContain(":root[data-theme");
  });
});


describe("publishing readiness save-state parity", () => {
  it("blocks publishing when a valid setup task changed after the last successful save", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const savedDocument = structuredClone(template.defaultDocument);
    const draftDocument = structuredClone(savedDocument);
    savedDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "header")!.props.brandName = "North Star Fitness";
    draftDocument.sections.find((section: SiteDocument["sections"][number]) => section.type === "header")!.props.brandName = "North Star Fitness Club";
    const review = publishReview({ packageId: template.manifest.id, document: draftDocument, savedDocument, definitions: template.schema.sections });
    expect(review.blocking.map((item) => item.id)).toContain("unsaved-setup");
  });
});
