import * as templateRuntime from "@/features/templates/template-runtime";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import TemplatePreviewRenderer from "@/features/templates/template-renderers";
import PublishedTemplateRenderer from "@/features/templates/published-template-renderer";
import { applyBioDesign, applySkillPalette } from "@/features/templates/design-presets";
import RentalTemplate from "@/features/templates/packages/rent-anything-auto/v1/Template";
import BioStudioTemplate from "@/features/templates/packages/bio-studio/v1/Template.jsx";
import GymMembershipTemplate from "@/features/templates/packages/gym-membership-manager/v1/Template.jsx";
import SkillBridgeEducationTemplate from "@/features/templates/packages/skillbridge-education/v1/Template.jsx";
import ReadyMadeSectionPicker from "@/features/templates/ready-made-section-picker";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { createUniversalSimpleEditingManifest } from "@/site-studio/editor/simple-editor-manifest-adapter.js";
import { resolveSimpleEditorPreviewSelection } from "@/site-studio/editor/simple-editor-preview-selection.js";
import { isSafeCustomerUrl } from "@/features/templates/customer-url";

// Vitest runs outside Next's webpack preload lifecycle. Load the actual
// modules through React suspense so the markup includes their resolved content.
vi.mock("next/dynamic", async () => ({ default: (await import("react")).lazy }));

describe("migrated launch template renderers", () => {
  it("renders the Gym Membership Manager with the FFL dark-orange design instead of BioStudio", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={template.defaultDocument} preview />
    );
    expect(html).toContain('class="gym-public"');
    expect(html).toContain("Push Your Limits with Us");
    expect(html).toContain("MEMBERSHIPS");
    expect(html).toContain("Personal Training");
    expect(html).not.toContain('class="bio-studio"');
  });

  it("carries saved customer palettes through the published template renderer", async () => {
    // next/dynamic suspends until its template chunk is ready.
    async function renderPublished(element: React.ReactElement) {
      const stream = await renderToReadableStream(element);
      await stream.allReady;
      return new Response(stream).text();
    }
    const bio = getTemplatePackage("bio-studio")!;
    const bioDocument = applyBioDesign(structuredClone(bio.defaultDocument), { palette: "lavender" });
    const bioHtml = await renderPublished(
      <PublishedTemplateRenderer
        siteId="00000000-0000-4000-8000-000000000001"
        templateId={bio.manifest.id}
        document={bioDocument}
        assetUrls={{}}
      />
    );
    expect(bioHtml).toContain('data-bio-palette="lavender"');
    expect(bioHtml).toContain("--bio-canvas:#F7F5FF");

    const skill = getTemplatePackage("skillbridge-education")!;
    const skillDocument = applySkillPalette(structuredClone(skill.defaultDocument), "sage");
    const skillHtml = await renderPublished(
      <PublishedTemplateRenderer
        siteId="00000000-0000-4000-8000-000000000002"
        templateId={skill.manifest.id}
        document={skillDocument}
        assetUrls={{}}
      />
    );
    expect(skillHtml).toContain('data-skill-palette="sage"');
    expect(skillHtml).toContain("--dimw-canvas:#f6faf7");
  });

  it("keeps the Gym Membership Manager template directly renderable for published sites", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const html = renderToStaticMarkup(
      <GymMembershipTemplate document={template.defaultDocument} assetUrls={{}} preview />
    );
    expect(html).toContain('data-gym-template="ffl"');
    expect(html).toContain("Join now");
    expect(html).toContain("Choose your membership");
  });

  it("keeps every bundled Gym CTA and navigation URL inside the shared safe-link contract", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const invalid: string[] = [];
    const visit = (value: unknown, path: string) => {
      if (Array.isArray(value)) {
        value.forEach((item, index) => visit(item, path + "[" + index + "]"));
      } else if (value && typeof value === "object") {
        for (const [key, child] of Object.entries(value)) {
          const childPath = path + "." + key;
          if (typeof child === "string" && /(?:url|href|website)$/i.test(key) && !isSafeCustomerUrl(child)) {
            invalid.push(childPath);
          }
          visit(child, childPath);
        }
      }
    };
    visit(template.defaultDocument, "$");
    expect(invalid).toEqual([]);
    expect(template.defaultDocument.sections.find((section) => section.type === "header")?.props.ctaHref).toBe("#sec_products");
  });


  it("keeps operator demo controls out of the customer-facing RentAnything preview", () => {
    const template = getTemplatePackage("rent-anything-auto")!;
    const html = renderToStaticMarkup(
      <RentalTemplate document={template.defaultDocument} preview />
    );
    expect(html).not.toContain("Fleet Studio");
    expect(html).not.toContain("Reset demo");
    expect(html).toContain("Sample vehicles are shown in this private preview");
    expect(html).not.toContain('class="ra-demo"');
  });
  it("exposes the RentAnything canvas selection contract and guided section anchors", () => {
    const rentalSource = readFileSync(new URL("../src/features/templates/packages/rent-anything-auto/v1/Template.tsx", import.meta.url), "utf8");
    for (const binding of [
      'data-av-path="props.businessName"',
      'data-av-path="props.city"',
      'data-av-path="props.headline"',
      'data-av-path="props.subtitle"',
      'data-av-path="props.heading"',
      'data-av-path="props.pickupPoint"',
      'data-av-path="props.instructions"',
    ]) expect(rentalSource).toContain(binding);
    expect(rentalSource).toContain("data-av-section-root");
    expect(rentalSource).toContain("data-av-section-id={s.id}");
  });

  it("exposes direct text editing for BioStudio enquiry copy and repeated footer branding", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = structuredClone(template.defaultDocument);
    document.sections.find((section) => section.type === "services")!.enabled = true;
    const html = renderToStaticMarkup(
      <BioStudioTemplate document={document} assetUrls={{}} preview onSubmitEnquiry={async () => undefined} />
    );
    for (const path of ["props.enquiryEyebrow","props.enquiryTitle","props.enquiryDescription","props.nameLabel","props.emailLabel","props.emailHint","props.phoneLabel","props.phoneHint","props.messageLabel","props.consentLabel","props.submitLabel","props.previewMessage","props.whatsappUnavailableLabel"]) {
      expect(html).toContain('data-av-path="' + path + '"');
    }
    expect(html).toContain('data-av-path="props.brandName" data-av-section-id="sec_header"');
    expect(html).toContain('data-av-path="props.items.@service_01.ctaLabel"');
    const manifest = createUniversalSimpleEditingManifest({
      ...template.schema,
      packageId: template.manifest.id,
      name: template.manifest.name,
    }, document);
    const services = document.sections.find((section) => section.type === "services")!;
    expect(resolveSimpleEditorPreviewSelection(manifest, document, services.id, "props.items.@service_01.ctaLabel")).not.toBeNull();
  });

  it("renders accessible, editable empty image slots in BioStudio", () => {
    const template = getTemplatePackage("bio-studio")!;
    const html = renderToStaticMarkup(
      <BioStudioTemplate document={template.defaultDocument} assetUrls={{}} preview={false} previewContextDocument={undefined} />
    );
    expect(html).toContain('role="img" aria-label="Add photo placeholder for Business introduction image"');
    expect(html).toContain('role="img" aria-label="Add photo placeholder for Your first product"');
    expect(html).toContain('data-av-path="props.heroImageAssetId"');
    expect(html).toContain('data-av-path="props.items.@product_01.assetId"');
  });

  it("keeps the template runtime limited to its active preview-link helper", () => {
    expect(Object.keys(templateRuntime).sort()).toEqual(["CustomerPreviewLink"]);
  });

  it("does not retain the removed SkillBridge hero-note styles", () => {
    const css = readFileSync(new URL("../src/features/templates/packages/skillbridge-education/v1/styles.css", import.meta.url), "utf8");
    expect(css).not.toContain(".dimw-hero-note");
  });

  it("renders accessible, editable empty image slots in SkillBridge", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const html = renderToStaticMarkup(
      <SkillBridgeEducationTemplate document={template.defaultDocument} assetUrls={{}} preview={false} onSubmitEnquiry={undefined} onSubmitUnifiedForm={undefined} onCustomerTest={undefined} />
    );
    expect(html).toContain('aria-label="Academy learning image placeholder for Learning materials and study resources"');
    expect(html).toContain('aria-label="Add course image placeholder for Foundation"');
    expect(html).toContain('data-av-path="props.heroImageAssetId"');
    expect(html).toContain('data-av-path="props.items.@course_1.assetId"');
  });

  it("exposes direct text editing for SkillBridge course, contact and admission form copy", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const document = structuredClone(template.defaultDocument);
    document.sections.find((section) => section.type === "enquiry_form")!.enabled = true;
    const contact = document.sections.find((section) => section.type === "contact_info")!;
    contact.props.phone = "+911234567890";
    contact.props.email = "admissions@example.com";
    contact.props.whatsapp = "+919876543210";
    contact.props.website = "https://example.com";
    const html = renderToStaticMarkup(
      <SkillBridgeEducationTemplate document={document} assetUrls={{}} preview />
    );
    for (const path of ["props.addressLabel","props.phoneLabel","props.emailLabel","props.whatsappLabel","props.websiteLabel","props.eyebrow","props.consentText","props.nameLabel","props.messageLabel","props.submitButtonLabel","props.successMessage","props.items.@course_1.ctaLabel"]) {
      expect(html).toContain('data-av-path="' + path + '"');
    }
    expect(html).toContain('data-av-path="props.brandName" data-av-section-id="sec_header"');
    const manifest = createUniversalSimpleEditingManifest({
      ...template.schema,
      packageId: template.manifest.id,
      name: template.manifest.name,
    }, document);
    const services = document.sections.find((section) => section.type === "services")!;
    expect(resolveSimpleEditorPreviewSelection(manifest, document, services.id, "props.items.@course_1.ctaLabel")).not.toBeNull();
  });

  it("renders descriptive alt text for the primary sample content images", () => {
    const bio = getTemplatePackage("bio-studio")!;
    const skill = getTemplatePackage("skillbridge-education")!;
    const bioHtml = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={bio.manifest.id} document={bio.defaultDocument} cataloguePreview />
    );
    const skillHtml = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={skill.manifest.id} document={skill.defaultDocument} cataloguePreview />
    );
    expect(bioHtml).toContain('alt="Gold pendant necklace"');
    expect(bioHtml).toContain('alt="Aquamarine bracelet"');
    expect(skillHtml).toContain('alt="Foundation"');
    expect(skillHtml).toContain('alt="Exam preparation"');
    expect(skillHtml).toContain('alt="Skill development"');
  });
  it("renders the original BioStudio storefront sections and visual root", () => {
    const template = getTemplatePackage("bio-studio")!;
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={template.defaultDocument} />
    );
    expect(html).toContain('class="bio-studio"');
    expect(html).toContain("Your Little Shop");
    expect(html).toContain("bio-card");
    expect(html).toContain("WhatsApp not configured");
  });

  it("shows actual draft copy in editor previews while keeping curated copy in catalogue previews", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = structuredClone(template.defaultDocument);
    const header = document.sections.find((section) => section.type === "header")!;
    const hero = document.sections.find((section) => section.type === "hero")!;
    header.props.brandName = "My Customer Business";
    hero.props.headline = "Our real customer headline";

    const editorHtml = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(editorHtml).toContain("My Customer Business");
    expect(editorHtml).toContain("Our real customer headline");
    expect(editorHtml).not.toContain("The Bloom Store");
    expect(editorHtml).not.toContain("Small treasures. Everyday joy.");

    const catalogueHtml = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} cataloguePreview />
    );
    expect(catalogueHtml).toContain("The Bloom Store");
    expect(catalogueHtml).toContain("Small treasures. Everyday joy.");
  });

  it("uses supplied private asset URLs for customer-owned image fields without replacing them with samples", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = structuredClone(template.defaultDocument);
    const products = document.sections.find((section) => section.type === "products")!;
    const items = products.props.items as Array<Record<string, unknown>>;
    items[0].assetId = "customer-private-asset";
    const signedUrl = "https://storage.example.test/object/sign/private-image?token=example";
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} assetUrls={{ "customer-private-asset": signedUrl }} />
    );
    expect(html).toContain(signedUrl);
    expect(html).toContain('data-av-path="props.items.@product_01.assetId"');
  });

  it("renders safe email and telephone links in BioStudio", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = structuredClone(template.defaultDocument);
    const header = document.sections.find((section) => section.type === "header")!;
    header.props.showCta = true;
    header.props.ctaHref = "mailto:hello@example.com";
    const hero = document.sections.find((section) => section.type === "hero")!;
    hero.props.primaryCtaHref = "tel:+911234567890";

    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).toContain('href="mailto:hello@example.com"');
    expect(html).toContain('href="tel:+911234567890"');
  });

  it("keeps a required contact route visible in the SkillBridge admission renderer", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const document = {
      ...template.defaultDocument,
      sections: template.defaultDocument.sections.map((section) => section.type === "enquiry_form"
        ? { ...section, props: { ...section.props, showEmail: false, showPhone: false } }
        : section)
    };
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).toMatch(/<input(?=[^>]*name="email")(?=[^>]*required="")[^>]*>/);
    expect(html).not.toContain('name="phone"');
  });

  it("requires the phone field when SkillBridge email contact is disabled", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const document = {
      ...template.defaultDocument,
      sections: template.defaultDocument.sections.map((section) => section.type === "enquiry_form"
        ? { ...section, props: { ...section.props, showEmail: false, showPhone: true } }
        : section)
    };
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).toMatch(/<input(?=[^>]*name="phone")(?=[^>]*required="")[^>]*>/);
    expect(html).not.toContain('name="email"');
  });

  it("renders the original SkillBridge education sections and responsive visual root", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={template.defaultDocument} />
    );
    expect(html).toContain('class="skillbridge-template"');
    expect(html).toContain("SkillBridge Academy");
    expect(html).toContain("dimw-hero");
    expect(html).toContain("dimw-enquiry");
    expect(html).toContain("dimw-pricing");
  });

  it("preserves legacy responsive layout metadata when rendering existing documents", () => {
    const template = getTemplatePackage("bio-studio")!;
    const section = template.defaultDocument.sections.find((item) => typeof item.props.title === "string")!;
    const document = structuredClone(template.defaultDocument);
    document.metadata.advancedEditor = {
      elements: {
        [section.id]: {
          responsive: {
            tablet: { padding: 20 },
            mobile: { padding: 28, columns: 2 }
          },
          elementLayouts: {
            "props.title": { x: 4, y: 8, rotation: 12, width: 300, height: 90 }
          },
          responsiveElementLayouts: {
            tablet: { "props.title": { x: 6, y: 10, width: 320 } },
            mobile: { "props.title": { x: 18, y: 12, width: 360, height: 120 } }
          }
        }
      }
    } as never;
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).toContain("@container (max-width: 900px) {");
    expect(html).toContain("@container (max-width: 600px) {");
    expect(html).toContain("grid-template-columns:repeat(2,minmax(0,1fr))");
    expect(html).toContain('data-av-path="props.title"');
    expect(html).toContain("translate:4px 8px");
    expect(html).toContain("rotate:12deg");
    expect(html).toContain("width:300px");
    expect(html).toContain("height:90px");
    expect(html).toContain("translate:6px 10px");
    expect(html).toContain("width:320px");
    expect(html).toContain("translate:18px 12px");
    expect(html).toContain("width:360px");
    expect(html).toContain("height:120px");
    expect(html).toContain("display:inline-block");
  });

  it("continues to honor legacy hidden-section metadata without exposing legacy editor UI", () => {
    const template = getTemplatePackage("bio-studio")!;
    const section = template.defaultDocument.sections.find((item) => item.type === "products")!;
    const document = structuredClone(template.defaultDocument);
    document.metadata.advancedEditor = { elements: { [section.id]: { visible: false } } } as never;
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).not.toContain('data-section-id="' + section.id + '"');
  });

  it("renders only the active template section's ready-made options without applying them", () => {
    const bio = getTemplatePackage("bio-studio")!;
    const bioHero = bio.defaultDocument.sections.find((section) => section.type === "hero")!;
    const bioHtml = renderToStaticMarkup(
      <ReadyMadeSectionPicker templateId={bio.manifest.id} document={bio.defaultDocument} sectionId={bioHero.id} onApply={() => undefined} />
    );
    expect(bioHtml).toContain("Ready-made designs");
    expect(bioHtml).toContain("Full Bleed");
    expect(bioHtml).toContain("Preview design");
    expect(bioHtml).toContain("Apply design");
    expect(bioHtml).not.toContain("Previewing:");
    expect(bioHtml).not.toContain("horizontal-editorial");
    expect(bio.defaultDocument.sections.find((section) => section.id === bioHero.id)?.props.layoutVariant).not.toBe("full-bleed");

    const skill = getTemplatePackage("skillbridge-education")!;
    const skillServices = skill.defaultDocument.sections.find((section) => section.type === "services")!;
    const skillHtml = renderToStaticMarkup(
      <ReadyMadeSectionPicker templateId={skill.manifest.id} document={skill.defaultDocument} sectionId={skillServices.id} onApply={() => undefined} />
    );
    expect(skillHtml).toContain("Horizontal Editorial");
    expect(skillHtml).not.toContain("Full Bleed");
  });

  it("fails closed for unknown renderer IDs", () => {
    const template = getTemplatePackage("bio-studio")!;
    expect(renderToStaticMarkup(
      <TemplatePreviewRenderer templateId="unknown" document={template.defaultDocument} />
    )).toBe("");
  });
});
