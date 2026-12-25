import { describe, expect, it } from "vitest";
type FlowSection = { id: string; type: string; enabled?: boolean; props: Record<string, unknown> };

import { changeFlowSectionVisibility, flowSectionLinks, flowSectionState, moveFlowSection } from "@/site-studio/editor/flow-sections.js";

const manifest = {
  sections: [
    { type: "header", required: true },
    { type: "hero" },
    { type: "services" },
    { type: "contact" },
    { type: "footer", required: true },
  ],
};
const baseDocument = {
  sections: [
    { id: "header-1", type: "header", props: {} },
    { id: "hero-1", type: "hero", props: { headline: "Welcome", primaryButtonHref: "#contact-1" } },
    { id: "services-1", type: "services", props: { heading: "Services" } },
    { id: "contact-1", type: "contact", props: { heading: "Contact us", phone: "1234567890" } },
    { id: "footer-1", type: "footer", props: {} },
  ],
};

describe("Creative Studio page section safeguards", () => {
  it("keeps required shell sections locked", () => {
    const state = flowSectionState(baseDocument, manifest, "header-1");
    expect(state.required).toBe(true);
    expect(state.canHide).toBe(false);
    expect(changeFlowSectionVisibility(baseDocument, manifest, "header-1", false)).toBe(baseDocument);
  });

  it("blocks hiding a section while another visible section links to it", () => {
    const links = flowSectionLinks(baseDocument, "contact-1");
    expect(links).toEqual([expect.objectContaining({ sectionId: "hero-1", type: "hero" })]);
    expect(flowSectionState(baseDocument, manifest, "contact-1").canHide).toBe(false);
    expect(changeFlowSectionVisibility(baseDocument, manifest, "contact-1", false)).toBe(baseDocument);
  });

  it("hides and restores optional sections without losing their content", () => {
    const hidden = changeFlowSectionVisibility(baseDocument, manifest, "services-1", false);
    expect(hidden).not.toBe(baseDocument);
    expect(hidden.sections.find((section: FlowSection) => section.id === "services-1")).toMatchObject({
      enabled: false,
      props: { heading: "Services" },
    });
    const restored = changeFlowSectionVisibility(hidden, manifest, "services-1", true);
    expect(restored.sections.find((section: FlowSection) => section.id === "services-1")).toMatchObject({
      enabled: true,
      props: { heading: "Services" },
    });
  });

  it("moves visible sections while preserving the header, footer and hidden section order", () => {
    const withHidden = changeFlowSectionVisibility(baseDocument, manifest, "services-1", false);
    const moved = moveFlowSection(withHidden, manifest, "contact-1", "up");
    expect(moved.sections.map((section: FlowSection) => section.id)).toEqual([
      "header-1", "contact-1", "services-1", "hero-1", "footer-1",
    ]);
    expect(moved.sections.find((section: FlowSection) => section.id === "services-1")?.enabled).toBe(false);
  });
});
