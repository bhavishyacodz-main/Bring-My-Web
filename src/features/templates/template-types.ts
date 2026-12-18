export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type EditorMode = "easy" | "simple" | "advanced" | "professional";
export type TemplateCategory = "business" | "education";
export type TemplatePublicationStatus = "published" | "unpublished";

export interface TemplateSectionSchema {
  type: string;
  required?: boolean;
  singleton?: boolean;
  propsSchema: JsonSchema;
  defaultProps?: Record<string, JsonValue>;
  editor?: readonly Record<string, unknown>[];
}

export interface JsonSchema {
  type?: "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  enum?: JsonValue[];
  default?: JsonValue;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
}

export interface LegacyTemplateSchema {
  packageId: string;
  packageVersion: string;
  documentSchemaVersion: number;
  sections: TemplateSectionSchema[];
  themeTokens?: Record<string, JsonValue>;
  [key: string]: unknown;
}

export interface SiteDocument {
  site: { title: string; description: string };
  sections: Array<{
    id: string;
    type: string;
    enabled: boolean;
    props: Record<string, JsonValue>;
  }>;
  registration: { fields: JsonValue[] };
  metadata: Record<string, JsonValue>;
}

export interface TemplatePackageManifest {
  id: string;
  slug: string;
  version: string;
  documentSchemaVersion: number;
  name: string;
  description: string;
  category: TemplateCategory;
  tags: readonly string[];
  useCases: readonly string[];
  sourceStatus: "active";
  publicationStatus: TemplatePublicationStatus;
  editorModes: readonly EditorMode[];
  modeReadiness: Readonly<Record<EditorMode, "schema-backed" | "planned" | "limited">>;
  source: {
    repository: "black-jee/bringmyweb-backup";
    branch: "work/unified-activation";
    treeSha: string;
    schemaBlobSha: string;
    defaultDocumentBlobSha: string;
  };
}

export interface TemplatePackage {
  manifest: TemplatePackageManifest;
  schema: LegacyTemplateSchema;
  defaultDocument: SiteDocument;
}
