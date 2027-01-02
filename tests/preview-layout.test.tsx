import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import { designFor, documentFor } from "@/features/templates/instant/model";

const sample = designFor("birthday-surprise")!;
const props = { templateId: sample.id, document: documentFor(sample, true) };

describe("Template preview layout", () => {
  it("opens a dedicated preview as a named full-screen dialog with device controls", () => {
    const html = renderToStaticMarkup(<TemplatePreviewFrame {...props} startExpanded />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("View details");
    for (const device of ["Auto", "Desktop", "Tablet", "Mobile"]) expect(html).toContain(device);
  });

  it("shows the supplied editing action and exact plan only when expanded", () => {
    const action = { editAction: <button>Edit for free</button>, planSummary: "Publish from ₹99 · 15 days" };
    const full = renderToStaticMarkup(<TemplatePreviewFrame {...props} {...action} startExpanded />);
    expect(full).toContain(action.planSummary);
    expect(full).toContain("Edit for free");
    const cover = renderToStaticMarkup(<TemplatePreviewFrame {...props} {...action} compact startExpanded />);
    expect(cover).not.toContain(action.planSummary);
    expect(cover).not.toContain("Edit for free");
  });

  it("keeps inline previews embedded until expanded", () => {
    const html = renderToStaticMarkup(<TemplatePreviewFrame {...props} />);
    expect(html).not.toContain('role="dialog"');
    expect(html).toContain("Full screen");
  });

  it("never lets a compact gallery cover take over the viewport", () => {
    const html = renderToStaticMarkup(<TemplatePreviewFrame {...props} compact startExpanded />);
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("View details");
    expect(html).toContain("customer-template-preview--compact");
  });
});
