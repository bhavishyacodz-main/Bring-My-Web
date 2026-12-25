import { describe, expect, it } from "vitest";
import gym from "../src/features/templates/packages/gym-membership-manager/v1/default-document.json" with { type: "json" };
import { getSmartStartSteps } from "../src/site-studio/editor/smart-start.js";
import { photoFramePlan } from "../src/site-studio/packages/bio-studio/crop-geometry.js";

const packageId = "tpl_gym_membership_manager_v1";
const definitions = [
  { type: "header", editor: [{ path: "props.brandName" }, { path: "props.logoAssetId" }] },
  { type: "hero", editor: [{ path: "props.subheadline" }, { path: "props.heroImageAssetId" }] },
  { type: "products", editor: [{ path: "props.items" }] },
  { type: "services", editor: [{ path: "props.items" }] },
  { type: "contact_info", editor: [{ path: "props.phone" }, { path: "props.whatsapp" }] },
];
const copy = () => structuredClone(gym);
const step = (steps, id) => steps.find(item => item.id === id);

describe("Gym setup completion", () => {
  it("does not let a saved logo complete the separate hero-image task", () => {
    const document = copy();
    document.sections.find(section => section.type === "header").props.logoAssetId = "ast_logo1234";
    const steps = getSmartStartSteps(packageId, document, definitions, {
      savedDocument: document,
      assetUrls: { ast_logo1234: "https://assets.example/logo.webp" },
    });
    expect(step(steps, "logo").status).toBe("saved");
    expect(step(steps, "hero-image").status).toBe("incomplete");
  });

  it("requires a resolvable saved asset before image tasks complete", () => {
    const document = copy();
    document.sections.find(section => section.type === "hero").props.heroImageAssetId = "ast_hero1234";
    const missing = getSmartStartSteps(packageId, document, definitions, { savedDocument: document });
    expect(step(missing, "hero-image").status).toBe("incomplete");
    const available = getSmartStartSteps(packageId, document, definitions, {
      savedDocument: document,
      assetUrls: { ast_hero1234: "https://assets.example/hero.webp" },
    });
    expect(step(available, "hero-image").status).toBe("saved");
  });

  it("shows a failed save instead of a false completion", () => {
    const savedDocument = copy();
    const draft = copy();
    draft.sections.find(section => section.type === "header").props.brandName = "Iron Forge Fitness";
    const steps = getSmartStartSteps(packageId, draft, definitions, { savedDocument, saveFailed: true });
    expect(step(steps, "brand").status).toBe("error");
    expect(step(steps, "brand").savedComplete).toBe(false);
  });

  it("marks draft-only completion as unsaved and saved completion as complete", () => {
    const savedDocument = copy();
    const draft = copy();
    draft.sections.find(section => section.type === "header").props.brandName = "Iron Forge Fitness";
    const unsaved = getSmartStartSteps(packageId, draft, definitions, { savedDocument });
    expect(step(unsaved, "brand").status).toBe("unsaved");
    const saved = getSmartStartSteps(packageId, draft, definitions, { savedDocument: draft });
    expect(step(saved, "brand").status).toBe("saved");
  });

  it("accepts explicit confirmation of existing Gym service names", () => {
    const document = copy();
    document.metadata.creativeStudioSetup = { confirmedServiceIds: ["service_personal"] };
    const steps = getSmartStartSteps(packageId, document, definitions, { savedDocument: document });
    expect(step(steps, "services").status).toBe("saved");
  });

  it("requires at least one valid active membership plan", () => {
    const document = copy();
    const invalid = getSmartStartSteps(packageId, document, definitions, {
      savedDocument: document,
      membershipPlans: [{ name: "Starter", price_inr: 0, duration_months: 1, is_active: true }],
    });
    expect(step(invalid, "products").status).toBe("incomplete");
    const valid = getSmartStartSteps(packageId, document, definitions, {
      savedDocument: document,
      membershipPlans: [{ name: "Monthly", price_inr: 1500, duration_months: 1, is_active: true }],
    });
    expect(step(valid, "products").status).toBe("saved");
  });
});

describe("shared image fitting", () => {
  it("supports bottom-aligned transparent cutouts in contain mode", () => {
    const centered = photoFramePlan(1200, 800, 3 / 4, 1, 0.5, 0.5, 0, "fit", 1200);
    const bottomAligned = photoFramePlan(1200, 800, 3 / 4, 1, 0.5, 1, 0, "fit", 1200);
    expect(bottomAligned.offsetY).toBeGreaterThan(centered.offsetY);
    expect(bottomAligned.outputWidth / bottomAligned.outputHeight).toBeCloseTo(3 / 4);
  });
});
