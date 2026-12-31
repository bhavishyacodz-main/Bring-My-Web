import { instant, instantPackage } from "@/features/templates/instant/model";
import rentalSchema from "./packages/rent-anything-auto/v1/source-schema.json";
import rentalDocument from "./packages/rent-anything-auto/v1/default-document.json";
import bioSchemaJson from "./packages/bio-studio/v1/source-schema.json";
import bioDefaultJson from "./packages/bio-studio/v1/default-document.json";
import skillSchemaJson from "./packages/skillbridge-education/v1/source-schema.json";
import skillDefaultJson from "./packages/skillbridge-education/v1/default-document.json";
import gymSchemaJson from "./packages/gym-membership-manager/v1/source-schema.json";
import gymDefaultJson from "./packages/gym-membership-manager/v1/default-document.json";
import type { LegacyTemplateSchema, SiteDocument, TemplatePackage, TemplatePackageManifest } from "./template-types";
import { validateTemplateDocument } from "./validate-template-document";

const SOURCE_TREE_SHA = "df3ae0d94f3dc206c12d376768836899f4210112";

const bioManifest: TemplatePackageManifest = {
  id: "tpl_biostudio_v1",
  slug: "bio-studio",
  version: "1.1.1",
  documentSchemaVersion: 2,
  name: "BioStudio — Instagram Storefront",
  description: "A mobile-first storefront for small sellers and creators, with product photos, prices and direct WhatsApp enquiries.",
  category: "business",
  tags: ["instagram", "bio-link", "products", "whatsapp", "small-business"],
  useCases: ["Instagram seller", "Home bakery", "Jewellery shop", "Makeup artist", "Independent creator"],
  sourceStatus: "active",
  publicationStatus: "published",
  editorMode: "easy",
  capabilities: { enquiries: true },
  source: {
    repository: "black-jee/bringmyweb-backup",
    branch: "work/unified-activation",
    treeSha: SOURCE_TREE_SHA,
    schemaBlobSha: "97084aefd48a411930eb658d84bb5ab63737b433",
    defaultDocumentBlobSha: "882d54d73802315a63187c02e926c367cc787be1"
  }
};

const skillManifest: TemplatePackageManifest = {
  id: "tpl_skillbridge_education_v1",
  slug: "skillbridge-education",
  version: "1.1.1",
  documentSchemaVersion: 2,
  name: "SkillBridge — Education & Coaching",
  description: "An education website with editable courses, fees, faculty profiles and admission enquiries.",
  category: "education",
  tags: ["education", "coaching", "courses", "tutoring", "admissions"],
  useCases: ["Coaching institute", "Private tutor", "Training centre", "Education academy"],
  sourceStatus: "active",
  publicationStatus: "published",
  editorMode: "easy",
  capabilities: { enquiries: true },
  source: {
    repository: "black-jee/bringmyweb-backup",
    branch: "work/unified-activation",
    treeSha: SOURCE_TREE_SHA,
    schemaBlobSha: "1519f09050e85f90cdbc8e2fdaa7266a38b556cd",
    defaultDocumentBlobSha: "e539d25f11cb23693ec32a2de7dae01e262b8ebf"
  }
};

const gymManifest: TemplatePackageManifest = {
  id: "tpl_gym_membership_manager_v1",
  slug: "gym-membership-manager",
  version: "1.0.2",
  documentSchemaVersion: 2,
  name: "Gym Membership Manager",
  description: "A simple gym website with an owner dashboard for members, membership renewals, payments and WhatsApp reminders.",
  category: "business",
  tags: ["gym", "fitness", "membership", "renewals", "payments", "whatsapp"],
  useCases: ["Gyms", "Fitness studios", "Local fitness clubs"],
  sourceStatus: "active",
  publicationStatus: "published",
  editorMode: "easy",
  capabilities: { enquiries: true },
  source: { kind: "native", directory: "packages/gym-membership-manager/v1" }
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function makePackage(manifest: TemplatePackageManifest, schema: unknown, document: unknown): TemplatePackage {
  const template = {
    manifest: deepFreeze(manifest),
    schema: deepFreeze(schema as LegacyTemplateSchema),
    defaultDocument: deepFreeze(document as SiteDocument)
  };
  const result = validateTemplateDocument(template.defaultDocument, template);
  if (!result.valid) throw new Error(`Invalid bundled template ${manifest.id}: ${result.issues.map((issue) => issue.path).join(", ")}`);
  if (template.schema.packageId !== manifest.id || template.schema.packageVersion !== manifest.version ||
      template.schema.documentSchemaVersion !== manifest.documentSchemaVersion) {
    throw new Error(`Template manifest identity does not match its schema: ${manifest.id}`);
  }
  return deepFreeze(template);
}

const rentalManifest: TemplatePackageManifest = {
  id: "tpl_rentanything_auto_v1",
  slug: "rent-anything-auto",
  version: "1.0.0",
  documentSchemaVersion: 1,
  name: "RentAnything — Auto Edition",
  description: "Offer self-drive and chauffeured rentals with availability, trip requests and Fleet Studio.",
  category: "business",
  tags: ["cars", "rental", "chauffeur"],
  useCases: ["Self-drive rentals", "Local travel operators"],
  sourceStatus: "active",
  publicationStatus: "unpublished",
  editorMode: "easy",
  source: { kind: "native", directory: "packages/rent-anything-auto/v1" }
};

const packages = [
  ...instant.map(d=>{const p=instantPackage(d);return makePackage(p.manifest,p.schema,p.defaultDocument);}),
  makePackage(bioManifest, bioSchemaJson, bioDefaultJson),
  makePackage(skillManifest, skillSchemaJson, skillDefaultJson),
  makePackage(rentalManifest, rentalSchema, rentalDocument),
  makePackage(gymManifest, gymSchemaJson, gymDefaultJson)
] as const;

const byId = new Map(packages.map((template) => [template.manifest.id, template]));
const bySlug = new Map(packages.map((template) => [template.manifest.slug, template]));

export function listTemplatePackages(): readonly TemplatePackage[] {
  return packages;
}

export function listPublishedTemplates(): readonly TemplatePackage[] {
  return packages.filter((template) => template.manifest.publicationStatus === "published");
}

export function getTemplatePackage(idOrSlug: string): TemplatePackage | undefined {
  return byId.get(idOrSlug) ?? bySlug.get(idOrSlug);
}

export function validateDocumentForTemplate(idOrSlug: string, document: unknown) {
  const template = getTemplatePackage(idOrSlug);
  if (!template) return { valid: false as const, issues: [{ path: "$", message: "Template is not registered" }] };
  return validateTemplateDocument(document, template);
}


export function templateSupportsEnquiries(idOrSlug: string): boolean {
  const manifest=getTemplatePackage(idOrSlug)?.manifest;
  return manifest?.capabilities?.enquiries === true || manifest?.id === "tpl_product_catalogue_v1";
}
