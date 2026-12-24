import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import GymMembershipTemplate from "../src/features/templates/packages/gym-membership-manager/v1/Template.jsx";
import { getTemplatePackage } from "../src/features/templates/template-registry";

describe("Gym cinematic hero", () => {
  it("uses the cinematic composition for new Gym websites and exposes its editor controls", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const hero = template.defaultDocument.sections.find((section) => section.type === "hero")!;
    const fields = template.schema.sections.find((section) => section.type === "hero")?.editor ?? [];
    const paths = fields.map((field) => field.path);

    expect(template.manifest.version).toBe("1.0.1");
    expect(hero.props.layoutVariant).toBe("cinematic");
    for (const path of [
      "props.imageStyle", "props.imagePosition", "props.imageScale", "props.imageAlignment",
      "props.headlineSize", "props.headlineAlignment", "props.backgroundLighting",
      "props.secondaryCtaMode", "props.videoUrl", "props.showEyebrow", "props.showSocialProof",
      "props.reviewRating", "props.reviewCount", "props.reviewLabel", "props.reviewCaption", "props.avatarOneAssetId",
      "props.avatarTwoAssetId", "props.avatarThreeAssetId", "props.showServiceChips",
      "props.serviceChipIds", "props.mobileImagePosition",
    ]) expect(paths).toContain(path);

    const html = renderToStaticMarkup(
      <GymMembershipTemplate document={template.defaultDocument} assetUrls={{}} preview />
    );
    expect(html).toContain('data-layout="cinematic"');
    expect(html).toContain('data-image-style="cutout"');
    expect(html).toContain("Personal Training");
    expect(html).toContain("Strength Training");
    expect(html).not.toContain("4.9 / 5");
    expect(html).not.toContain("1,700 reviews");
  });

  it("renders transparent athlete assets with contain fitting and owner-controlled scale", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const document = structuredClone(template.defaultDocument);
    const hero = document.sections.find((section) => section.type === "hero")!;
    hero.props.heroImageAssetId = "hero-cutout";
    hero.props.imageStyle = "cutout";
    hero.props.imageScale = 1.2;

    const html = renderToStaticMarkup(
      <GymMembershipTemplate document={document} assetUrls={{ "hero-cutout": "/athlete-transparent.webp" }} preview />
    );
    expect(html).toContain("gym-public-hero-image gym-public-image--cutout");
    expect(html).toContain("object-fit:contain");
    expect(html).toContain("scale(1.2)");
  });

  it("offers a video play action only for validated YouTube or Vimeo URLs", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const document = structuredClone(template.defaultDocument);
    const hero = document.sections.find((section) => section.type === "hero")!;
    hero.props.secondaryCtaMode = "video";
    hero.props.secondaryCtaLabel = "Watch gym tour";
    hero.props.videoUrl = "https://youtu.be/AbCdEf12345";

    const validHtml = renderToStaticMarkup(
      <GymMembershipTemplate document={document} assetUrls={{}} preview />
    );
    expect(validHtml).toContain("Watch gym tour");
    expect(validHtml).toContain('aria-haspopup="dialog"');
    expect(validHtml).not.toContain("<iframe");

    hero.props.videoUrl = "javascript:alert(1)";
    const invalidHtml = renderToStaticMarkup(
      <GymMembershipTemplate document={document} assetUrls={{}} preview />
    );
    expect(invalidHtml).not.toContain("gym-public-video-cta");
  });

  it("renders only selected service chips and never invents review counts", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const document = structuredClone(template.defaultDocument);
    const hero = document.sections.find((section) => section.type === "hero")!;
    hero.props.serviceChipIds = ["service_group"];
    hero.props.reviewRating = 0;
    hero.props.reviewCount = 0;

    const html = renderToStaticMarkup(
      <GymMembershipTemplate document={document} assetUrls={{}} preview />
    );
    const chipsStart = html.indexOf('class="gym-public-hero-chips"');
    const chipsEnd = html.indexOf("</div>", chipsStart);
    const chips = html.slice(chipsStart, chipsEnd);
    expect(chips).toContain("Group Classes");
    expect(chips).not.toContain("Personal Training");
    expect(html).not.toMatch(/\d(?:\.\d)? \/ 5/);
  });
});
