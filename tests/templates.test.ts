import { describe, expect, it } from "vitest";
import { getTemplatePackage, listPublishedTemplates, listTemplatePackages, validateDocumentForTemplate } from "@/features/templates/template-registry";
import { cloneTemplateDefaultDocument, validateTemplateDocument } from "@/features/templates/validate-template-document";

describe("trusted template package registry", () => {
  it("registers six instant designs and preserves historical package identities", () => {
    expect(listTemplatePackages().map((item) => item.manifest.slug)).toEqual(["birthday-surprise","digital-invitation","smart-registration","marriage-biodata","interactive-resume","product-catalogue","bio-studio", "skillbridge-education", "rent-anything-auto", "gym-membership-manager"]);
    expect(listPublishedTemplates().map((item) => item.manifest.slug)).toEqual(["birthday-surprise","digital-invitation","smart-registration","marriage-biodata","interactive-resume","product-catalogue","bio-studio", "skillbridge-education", "gym-membership-manager"]);
  });

  it.each(["bio-studio", "skillbridge-education", "rent-anything-auto", "gym-membership-manager"])("bundled %s document validates against its exact package schema", (slug) => {
    const template = getTemplatePackage(slug);
    expect(template).toBeDefined();
    expect(validateDocumentForTemplate(slug, template!.defaultDocument)).toEqual({ valid: true, issues: [] });
  });

  it("resolves stable package IDs and slugs but rejects unknown packages", () => {
    expect(getTemplatePackage("tpl_biostudio_v1")?.manifest.slug).toBe("bio-studio");
    expect(getTemplatePackage("tpl_gym_membership_manager_v1")?.manifest.slug).toBe("gym-membership-manager");
    expect(getTemplatePackage("not-a-template")).toBeUndefined();
    expect(validateDocumentForTemplate("not-a-template", {})).toMatchObject({ valid: false });
  });

  it("returns independent mutable copies of a starter document", () => {
    const template = getTemplatePackage("bio-studio")!;
    const first = cloneTemplateDefaultDocument(template);
    const second = cloneTemplateDefaultDocument(template);
    first.site.title = "Customer website";
    expect(second.site.title).toBe("Your Little Shop");
    expect(template.defaultDocument.site.title).toBe("Your Little Shop");
  });

  it("rejects unknown sections, duplicate IDs, and missing required sections", () => {
    const template = getTemplatePackage("bio-studio")!;
    const unknown = cloneTemplateDefaultDocument(template);
    unknown.sections.push({ id: "x", type: "script", enabled: true, props: {} });
    expect(validateDocumentForTemplate("bio-studio", unknown)).toMatchObject({ valid: false });

    const duplicate = cloneTemplateDefaultDocument(template);
    duplicate.sections[1] = { ...duplicate.sections[1], id: duplicate.sections[0].id };
    expect(validateDocumentForTemplate("bio-studio", duplicate)).toMatchObject({ valid: false });

    const missing = cloneTemplateDefaultDocument(template);
    missing.sections = missing.sections.filter((section) => section.type !== "hero");
    expect(validateDocumentForTemplate("bio-studio", missing)).toMatchObject({ valid: false });
  });

  it("rejects duplicate IDs in editable collection items", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = cloneTemplateDefaultDocument(template);
    const products = document.sections.find((section) => section.type === "products")!;
    const items = products.props.items as Array<Record<string, unknown>>;
    expect(items.length).toBeGreaterThan(1);
    items[1] = { ...items[1], id: items[0].id };

    const result = validateDocumentForTemplate("bio-studio", document);
    expect(result.valid).toBe(false);
    expect(result.issues).toContainEqual({
      path: "$.sections[2].props.items[1].id",
      message: "Collection item IDs must be unique within their list",
    });
  });
  it("rejects missing section props even when its schema has no type constraint", () => {
    const template = getTemplatePackage("bio-studio")!;
    const permissiveSchema = {
      ...template,
      schema: {
        ...template.schema,
        sections: template.schema.sections.map((section, index) => index === 0
          ? { ...section, propsSchema: {} }
          : section),
      },
    };
    const document = cloneTemplateDefaultDocument(template);
    delete (document.sections[0] as unknown as Record<string, unknown>).props;

    const result = validateTemplateDocument(document, permissiveSchema);
    expect(result.valid).toBe(false);
    expect(result.issues).toContainEqual({
      path: "$.sections[0].props",
      message: "Section props are required",
    });
  });

  it("rejects unknown document and section fields", () => {
    const template = getTemplatePackage("bio-studio")!;
    const extraRoot = cloneTemplateDefaultDocument(template) as typeof template.defaultDocument & { executable?: string };
    extraRoot.executable = "not allowed";
    expect(validateDocumentForTemplate("bio-studio", extraRoot)).toMatchObject({ valid: false });

    const extraSection = cloneTemplateDefaultDocument(template);
    (extraSection.sections[0] as unknown as Record<string, unknown>).renderer = "untrusted";
    expect(validateDocumentForTemplate("bio-studio", extraSection)).toMatchObject({ valid: false });
  });

  it("rejects extra properties and invalid values inside section props", () => {
    const template = getTemplatePackage("bio-studio")!;
    const invalid = cloneTemplateDefaultDocument(template);
    invalid.sections[0].props.untrustedMarkup = "<script>bad()</script>";
    expect(validateDocumentForTemplate("bio-studio", invalid)).toMatchObject({ valid: false });
  });

  it("rejects unsafe URL schemes in template-controlled link fields", () => {
    const template = getTemplatePackage("bio-studio")!;
    const unsafe = cloneTemplateDefaultDocument(template);
    unsafe.sections[0].props.ctaHref = "javascript:alert(1)";
    expect(validateDocumentForTemplate("bio-studio", unsafe)).toMatchObject({ valid: false });

    const whitespaceScheme = cloneTemplateDefaultDocument(template);
    whitespaceScheme.sections[0].props.ctaHref = " javascript:alert(1)";
    expect(validateDocumentForTemplate("bio-studio", whitespaceScheme)).toMatchObject({ valid: false });

    const protocolRelative = cloneTemplateDefaultDocument(template);
    protocolRelative.sections[0].props.ctaHref = "//attacker.example/path";
    expect(validateDocumentForTemplate("bio-studio", protocolRelative)).toMatchObject({ valid: false });
  });

  it("continues to accept safe local and HTTPS section links", () => {
    const template = getTemplatePackage("bio-studio")!;
    const safe = cloneTemplateDefaultDocument(template);
    safe.sections[0].props.ctaHref = "#sec_contact_info";
    expect(validateDocumentForTemplate("bio-studio", safe)).toEqual({ valid: true, issues: [] });

    const external = cloneTemplateDefaultDocument(template);
    external.sections[0].props.ctaHref = "https://example.com/contact";
    expect(validateDocumentForTemplate("bio-studio", external)).toEqual({ valid: true, issues: [] });
  });

  it("rejects link forms outside the portable renderer-compatible URL contract", () => {
    const template = getTemplatePackage("bio-studio")!;
    for (const href of ["http://example.com", "/contact", "../contact", "contact", "//example.com"]) {
      const document = cloneTemplateDefaultDocument(template);
      document.sections[0].props.ctaHref = href;
      expect(validateDocumentForTemplate("bio-studio", document)).toMatchObject({ valid: false });
    }
  });

  it("accepts safe email and telephone destinations", () => {
    const template = getTemplatePackage("bio-studio")!;
    const email = cloneTemplateDefaultDocument(template);
    email.sections[0].props.ctaHref = "mailto:hello@example.com";
    expect(validateDocumentForTemplate("bio-studio", email)).toEqual({ valid: true, issues: [] });

    const phone = cloneTemplateDefaultDocument(template);
    phone.sections[0].props.ctaHref = "tel:+911234567890";
    expect(validateDocumentForTemplate("bio-studio", phone)).toEqual({ valid: true, issues: [] });

    const invalidEmail = cloneTemplateDefaultDocument(template);
    invalidEmail.sections[0].props.ctaHref = "mailto:not-an-email";
    expect(validateDocumentForTemplate("bio-studio", invalidEmail)).toMatchObject({ valid: false });

    const invalidPhone = cloneTemplateDefaultDocument(template);
    invalidPhone.sections[0].props.ctaHref = "tel:call-me";
    expect(validateDocumentForTemplate("bio-studio", invalidPhone)).toMatchObject({ valid: false });
  });

  it("rejects non-finite numbers anywhere in the document", () => {
    const template = getTemplatePackage("bio-studio")!;
    const overflow = cloneTemplateDefaultDocument(template);
    (overflow.registration.fields as unknown[]).push(Number.POSITIVE_INFINITY);
    expect(validateDocumentForTemplate("bio-studio", overflow)).toMatchObject({ valid: false });
    expect(validateDocumentForTemplate("bio-studio", overflow).issues.some((issue) => /finite JSON/.test(issue.message))).toBe(true);
  });

  it("fails closed when numeric schema bounds are malformed or non-finite", () => {
    const template = getTemplatePackage("bio-studio")!;
    for (const invalidBound of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
      const malformedTemplate = {
        ...template,
        schema: {
          ...template.schema,
          sections: template.schema.sections.map((section, index) => index === 0
            ? {
                ...section,
                propsSchema: {
                  type: "object" as const,
                  properties: {
                    probe: { type: "number" as const, minimum: invalidBound, maximum: invalidBound },
                  },
                },
              }
            : section),
        },
      };
      const document = cloneTemplateDefaultDocument(template);
      document.sections[0].props = { probe: 1 };
      const result = validateTemplateDocument(document, malformedTemplate);
      expect(result.valid).toBe(false);
      expect(result.issues.some((issue) => /Schema (minimum|maximum) must be a finite number/.test(issue.message))).toBe(true);

      // Invalid bounds must be detected even when their optional property
      // is absent from the current document and would not be traversed by value validation.
      const absentOptionalTemplate = {
        ...template,
        schema: {
          ...template.schema,
          sections: template.schema.sections.map((section, index) => index === 0
            ? {
                ...section,
                propsSchema: {
                  type: "object" as const,
                  properties: {
                    optionalProbe: { type: "number" as const, minimum: invalidBound },
                  },
                },
              }
            : section),
        },
      };
      const absentOptionalResult = validateTemplateDocument(
        cloneTemplateDefaultDocument(template),
        absentOptionalTemplate,
      );
      expect(absentOptionalResult.valid).toBe(false);
      expect(absentOptionalResult.issues.some((issue) => /Schema minimum must be a finite number/.test(issue.message))).toBe(true);

      const stringSchemaTemplate = {
        ...template,
        schema: {
          ...template.schema,
          sections: template.schema.sections.map((section, index) => index === 0
            ? {
                ...section,
                propsSchema: {
                  type: "object" as const,
                  properties: {
                    probe: { type: "string" as const, maximum: invalidBound },
                  },
                },
              }
            : section),
        },
      };
      const stringDocument = cloneTemplateDefaultDocument(template);
      stringDocument.sections[0].props = { probe: "valid text" };
      const stringResult = validateTemplateDocument(stringDocument, stringSchemaTemplate);
      expect(stringResult.valid).toBe(false);
      expect(stringResult.issues.some((issue) => /Schema maximum must be a finite number/.test(issue.message))).toBe(true);
    }
  });

  it("enforces numeric multipleOf constraints and rejects malformed multipleOf schemas", () => {
    const template = getTemplatePackage("bio-studio")!;
    const multipleTemplate = {
      ...template,
      schema: {
        ...template.schema,
        sections: template.schema.sections.map((section, index) => index === 0
          ? { ...section, propsSchema: {
              type: "object" as const,
              properties: { probe: { type: "number" as const, multipleOf: 0.25 } },
            } }
          : section),
      },
    };
    const document = cloneTemplateDefaultDocument(template);
    document.sections[0].props = { probe: 0.3 };
    const invalid = validateTemplateDocument(document, multipleTemplate);
    expect(invalid.valid).toBe(false);
    expect(invalid.issues).toContainEqual({
      path: "$.sections[0].props.probe",
      message: "Number is not a multiple of 0.25",
    });

    document.sections[0].props.probe = 0.5;
    expect(validateTemplateDocument(document, multipleTemplate)).toEqual({ valid: true, issues: [] });

    for (const multipleOf of [0, -1, Number.POSITIVE_INFINITY, Number.NaN]) {
      const malformedTemplate = {
        ...template,
        schema: {
          ...template.schema,
          sections: template.schema.sections.map((section, index) => index === 0
            ? { ...section, propsSchema: {
                type: "object" as const,
                properties: { optionalProbe: { type: "number" as const, multipleOf } },
              } }
            : section),
        },
      };
      const result = validateTemplateDocument(cloneTemplateDefaultDocument(template), malformedTemplate);
      expect(result.valid).toBe(false);
      expect(result.issues.some((issue) => issue.message === "Schema multipleOf must be a positive finite number")).toBe(true);
    }
  });

  it("rejects malformed non-bound schema keywords and registration limits", () => {
    const template = getTemplatePackage("bio-studio")!;
    const malformedSchemas = [
      { type: "unsupported" }, { type: "object", properties: "not-an-object" },
      { type: "array", items: null }, { type: "object", required: "title" },
      { type: "string", enum: "one" }, { type: "string", enum: [Number.POSITIVE_INFINITY] },
      { type: "object", additionalProperties: "false" },
      { type: "array", minItems: 1.5 }, { type: "string", maxLength: Number.MAX_SAFE_INTEGER },
    ];
    for (const propsSchema of malformedSchemas) {
      const malformedTemplate = { ...template, schema: { ...template.schema,
        sections: template.schema.sections.map((section, index) => index === 0 ? { ...section, propsSchema: propsSchema as never } : section) } };
      expect(validateTemplateDocument(cloneTemplateDefaultDocument(template), malformedTemplate).valid).toBe(false);
    }
    for (const maxFields of ["8", -1, 1.5, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER, null]) {
      const malformedTemplate = { ...template, schema: { ...template.schema, registration: { maxFields } } };
      const result = validateTemplateDocument(cloneTemplateDefaultDocument(template), malformedTemplate);
      expect(result.valid).toBe(false);
      expect(result.issues.some((issue) => /maxFields/.test(issue.message))).toBe(true);
    }

    const invalidSectionMetadata = [
      { ...template.schema.sections[0], required: "false" },
      { ...template.schema.sections[0], singleton: 1 },
      { ...template.schema.sections[0], type: "" },
      { ...template.schema.sections[0], propsSchema: null },
    ];
    for (const definition of invalidSectionMetadata) {
      const malformedTemplate = { ...template, schema: { ...template.schema, sections: [definition] } } as unknown as typeof template;
      expect(validateTemplateDocument(cloneTemplateDefaultDocument(template), malformedTemplate).valid).toBe(false);
    }
    const duplicateTypes = { ...template, schema: { ...template.schema,
      sections: [template.schema.sections[0], { ...template.schema.sections[0] }] } };
    expect(validateTemplateDocument(cloneTemplateDefaultDocument(template), duplicateTypes).valid).toBe(false);
  });

  it("matches numeric enum values using JavaScript number semantics", () => {
    const template = getTemplatePackage("bio-studio")!;
    const enumTemplate = {
      ...template,
      schema: {
        ...template.schema,
        sections: template.schema.sections.map((section, index) => index === 0
          ? { ...section, propsSchema: { type: "object" as const, properties: {
              probe: { enum: [9007199254740992] },
            } } }
          : section),
      },
    };
    const document = cloneTemplateDefaultDocument(template);
    document.sections[0].props = { probe: JSON.parse("9007199254740993") as number };
    expect(validateTemplateDocument(document, enumTemplate).valid).toBe(true);

    const zeroEnumTemplate = {
      ...enumTemplate,
      schema: {
        ...enumTemplate.schema,
        sections: enumTemplate.schema.sections.map((section, index) => index === 0
          ? { ...section, propsSchema: { type: "object" as const, properties: { probe: { enum: [0] } } } }
          : section),
      },
    };
    document.sections[0].props = { probe: -0 };
    expect(validateTemplateDocument(document, zeroEnumTemplate).valid).toBe(true);
  });

  it("validates registration limits even when the customer registration document is malformed", () => {
    const template = getTemplatePackage("bio-studio")!;
    const malformedTemplate = {
      ...template,
      schema: { ...template.schema, registration: { maxFields: 1.5 } },
    };
    const document = cloneTemplateDefaultDocument(template);
    (document.registration as unknown as { fields: unknown }).fields = null;
    const result = validateTemplateDocument(document, malformedTemplate);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => /maxFields/.test(issue.message))).toBe(true);
  });

  it("rejects non-JSON data in ignored template schema extension fields", () => {
    const template = getTemplatePackage("bio-studio")!;
    const malformedTemplate = {
      ...template,
      schema: {
        ...template.schema,
        vendorExtension: { annotation: Number.POSITIVE_INFINITY },
      },
    };
    const result = validateTemplateDocument(cloneTemplateDefaultDocument(template), malformedTemplate);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => /finite JSON data/.test(issue.message))).toBe(true);
  });

  it("rejects template schemas that exceed depth or node budgets before recursive validation", () => {
    const template = getTemplatePackage("bio-studio")!;
    let deeplyNestedSchema: unknown = { type: "string" };
    for (let index = 0; index < 65; index += 1) {
      deeplyNestedSchema = { properties: { child: deeplyNestedSchema } };
    }
    const deepTemplate = {
      ...template,
      schema: {
        ...template.schema,
        sections: template.schema.sections.map((section, index) => index === 0
          ? { ...section, propsSchema: deeplyNestedSchema as never }
          : section),
      },
    };
    expect(validateTemplateDocument(cloneTemplateDefaultDocument(template), deepTemplate).valid).toBe(false);

    const oversizedTemplate = {
      ...template,
      schema: {
        ...template.schema,
        sections: template.schema.sections.map((section, index) => index === 0
          ? { ...section, propsSchema: { enum: Array(50_000).fill(null) } }
          : section),
      },
    };
    expect(validateTemplateDocument(cloneTemplateDefaultDocument(template), oversizedTemplate).valid).toBe(false);
  });

  it("rejects documents with excessive nesting", () => {
    const template = getTemplatePackage("bio-studio")!;
    const deeplyNested = cloneTemplateDefaultDocument(template);
    let nested: Record<string, unknown> = {};
    for (let index = 0; index < 70; index += 1) nested = { child: nested };
    deeplyNested.metadata.deep = nested as never;
    expect(validateDocumentForTemplate("bio-studio", deeplyNested)).toMatchObject({ valid: false });
    expect(validateDocumentForTemplate("bio-studio", deeplyNested).issues.some((issue) => /nesting/.test(issue.message))).toBe(true);
  });

  it("rejects wide documents before building an oversized traversal frontier", () => {
    const template = getTemplatePackage("bio-studio")!;
    const wideDocument = cloneTemplateDefaultDocument(template);
    wideDocument.metadata.bulkValues = Array(50_000).fill(null);
    const result = validateDocumentForTemplate("bio-studio", wideDocument);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => /node count/.test(issue.message))).toBe(true);
  });

  it("exposes one supported editor experience for every template", () => {
    for (const template of listTemplatePackages()) {
      expect(template.manifest.editorMode).toBe("easy");
      expect("editorModes" in template.manifest).toBe(false);
      expect("modeReadiness" in template.manifest).toBe(false);
      expect(template.defaultDocument.sections.length).toBeGreaterThan(0);
    }
  });
  it("enforces the commercial collection caps for BioStudio and SkillBridge", () => {
    const bio = getTemplatePackage("bio-studio")!;
    const productsDocument = cloneTemplateDefaultDocument(bio);
    const products = productsDocument.sections.find((section) => section.type === "products")!;
    products.props.items = Array.from({ length: 51 }, (_, index) => ({ id: "product-" + index }));
    expect(validateDocumentForTemplate("bio-studio", productsDocument).valid).toBe(false);

    const skill = getTemplatePackage("skillbridge-education")!;
    const coursesDocument = cloneTemplateDefaultDocument(skill);
    const courses = coursesDocument.sections.find((section) => section.type === "services")!;
    courses.props.items = Array.from({ length: 31 }, (_, index) => ({ id: "course-" + index }));
    expect(validateDocumentForTemplate("skillbridge-education", coursesDocument).valid).toBe(false);

    const facultyDocument = cloneTemplateDefaultDocument(skill);
    const faculty = facultyDocument.sections.find((section) => section.type === "portfolio")!;
    faculty.props.items = Array.from({ length: 21 }, (_, index) => ({ id: "faculty-" + index }));
    expect(validateDocumentForTemplate("skillbridge-education", facultyDocument).valid).toBe(false);
  });

});
