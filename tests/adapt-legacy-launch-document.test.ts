import { describe, expect, it } from "vitest";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { adaptLegacyLaunchDocument } from "@/server/sites/adapt-legacy-launch-document";

describe("adaptLegacyLaunchDocument", () => {
  it("fills newly introduced defaults while preserving saved customer values", () => {
    const template = getTemplatePackage("tpl_biostudio_v1");
    if (!template) throw new Error("BioStudio package is missing");
    const legacy = JSON.parse(JSON.stringify(template.defaultDocument)) as {
      site: { title: string };
      sections: Array<{ type: string; props: Record<string, unknown> }>;
    };
    legacy.site.title = "My saved shop";
    const services = legacy.sections.find((section) => section.type === "services");
    if (!services) throw new Error("BioStudio services starter is missing");
    services.props.title = "My actual services";
    const items = services.props.items as Array<Record<string, unknown>>;
    delete items[0].label;

    const adapted = adaptLegacyLaunchDocument(legacy, "1.0.0", 1, template);
    expect(adapted).not.toBeNull();
    expect(adapted?.site.title).toBe("My saved shop");
    const adaptedServices = adapted?.sections.find((section) => section.type === "services");
    expect(adaptedServices?.props.title).toBe("My actual services");
    expect((adaptedServices?.props.items as Array<Record<string, unknown>>)[0].label).toBe("Popular");
    expect(items[0].label).toBeUndefined();
  });

  it("does not adapt unknown or future document versions", () => {
    const template = getTemplatePackage("tpl_biostudio_v1");
    if (!template) throw new Error("BioStudio package is missing");
    expect(adaptLegacyLaunchDocument({}, "2.0.0", 3, template)).toBeNull();
    expect(adaptLegacyLaunchDocument({}, "1.0.0", 1, template)).toBeNull();
  });

  it("leaves current template documents unchanged", () => {
    const template = getTemplatePackage("tpl_rentanything_auto_v1");
    if (!template) throw new Error("RentAnything package is missing");
    const source = template.defaultDocument;
    expect(adaptLegacyLaunchDocument(source, "1.0.0", 1, template)).toBe(source);
  });
});
