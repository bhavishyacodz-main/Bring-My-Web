import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (path) => JSON.parse(readFileSync(resolve(root, path), "utf8"));
const packages = [
  {
    id: "tpl_biostudio_v1",
    version: "1.0.0",
    schemaVersion: 1,
    schema: readJson("src/features/templates/packages/bio-studio/v1/source-schema.json"),
    document: readJson("src/features/templates/packages/bio-studio/v1/default-document.json"),
  },
  {
    id: "tpl_skillbridge_education_v1",
    version: "1.0.0",
    schemaVersion: 1,
    schema: readJson("src/features/templates/packages/skillbridge-education/v1/source-schema.json"),
    document: readJson("src/features/templates/packages/skillbridge-education/v1/default-document.json"),
  },
];

const secureDraftWritesMigration = readFileSync(resolve(root, "supabase/migrations/20261220100000_secure_site_draft_writes.sql"), "utf8");
const secureSiteCreationMigration = readFileSync(resolve(root, "supabase/migrations/20261220110000_secure_site_creation.sql"), "utf8");
const templateRegistryMigration = readFileSync(resolve(root, "supabase/migrations/20261220120000_authoritative_site_template_registry.sql"), "utf8");
const boundDraftWritesMigration = readFileSync(resolve(root, "supabase/migrations/20261220130000_bound_draft_rpc_writes.sql"), "utf8");
const siteSlugMigration = readFileSync(resolve(root, "supabase/migrations/20261220140000_bound_site_slug_length.sql"), "utf8");
const restrictSiteDeletesMigration = readFileSync(resolve(root, "supabase/migrations/20261220150000_restrict_direct_site_deletes.sql"), "utf8");
const urlMigration = readFileSync(resolve(root, "supabase/migrations/20261220160000_customer_url_contract.sql"), "utf8");
const validationMigration = readFileSync(resolve(root, "supabase/migrations/20261220170000_versioned_template_document_validation.sql"), "utf8");

let PGlite;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
} catch {
  throw new Error(
    "PGlite is not installed. For a temporary Termux compatibility check, run: " +
    "npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3"
  );
}

const database = await PGlite.create({ dataDir: "memory://" });
const userId = "11111111-1111-4111-8111-111111111111";
let checks = 0;

async function expectRejected(label, action) {
  let rejected = false;
  try {
    await action();
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Expected PostgreSQL to reject: " + label);
  checks += 1;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function findUrlField(value, path = []) {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findUrlField(value[index], [...path, index]);
      if (found) return found;
    }
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      const next = [...path, key];
      if (typeof child === "string" && /(?:url|href|website)$/i.test(key)) return next;
      const found = findUrlField(child, next);
      if (found) return found;
    }
  }
  return null;
}

function findEnumPath(schema, value, path = []) {
  if (schema?.enum && path.length > 0) return path;
  if (schema?.properties && value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, childSchema] of Object.entries(schema.properties)) {
      if (Object.hasOwn(value, key)) {
        const found = findEnumPath(childSchema, value[key], [...path, key]);
        if (found) return found;
      }
    }
  }
  return null;
}

function setPath(rootValue, path, value) {
  let current = rootValue;
  for (const part of path.slice(0, -1)) current = current[part];
  current[path.at(-1)] = value;
}

async function insertSite(id, template, document) {
  await database.query(
    "INSERT INTO public.sites (id, user_id, name, slug, template_id, template_version, content_schema_version, draft_content, revision) VALUES ($1::uuid, $2::uuid, 'Test site', $7, $3, $4, $5, $6::jsonb, 0)",
    [id, userId, template.id, template.version, template.schemaVersion, JSON.stringify(document), "site-" + id.replaceAll("-", "").slice(0, 24)]
  );
}

async function saveDirect(id, document, revision = 0, schemaVersion = 1) {
  await database.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [userId]);
  await database.exec("SET ROLE authenticated");
  try {
    return await database.query(
      "SELECT * FROM public.save_site_draft($1::uuid, $2::bigint, $3::jsonb, $4::integer)",
      [id, revision, JSON.stringify(document), schemaVersion]
    );
  } finally {
    await database.exec("RESET ROLE");
  }
}

async function saveDirectJson(id, jsonText, revision = 0, schemaVersion = 1) {
  await database.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [userId]);
  await database.exec("SET ROLE authenticated");
  try {
    return await database.query(
      "SELECT * FROM public.save_site_draft($1::uuid, $2::bigint, $3::jsonb, $4::integer)",
      [id, revision, jsonText, schemaVersion]
    );
  } finally {
    await database.exec("RESET ROLE");
  }
}

async function authenticatedQuery(sql, params = []) {
  await database.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [userId]);
  await database.exec("SET ROLE authenticated");
  try {
    return await database.query(sql, params);
  } finally {
    await database.exec("RESET ROLE");
  }
}

async function createDirect(name, slug, templateId) {
  return authenticatedQuery(
    "SELECT * FROM public.create_site_draft($1, $2, $3)",
    [name, slug, templateId]
  );
}

async function revisionOf(id) {
  const result = await database.query("SELECT revision FROM public.sites WHERE id = $1::uuid", [id]);
  return Number(result.rows[0].revision);
}

try {
  await database.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $auth_uid$
        SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
      $auth_uid$;
    GRANT USAGE ON SCHEMA auth TO authenticated;

    CREATE TABLE public.sites (
      id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
      user_id uuid NOT NULL,
      name text NOT NULL,
      slug text NOT NULL,
      template_id text NOT NULL,
      template_version text NOT NULL,
      content_schema_version integer NOT NULL,
      draft_content jsonb NOT NULL,
      status text NOT NULL DEFAULT 'draft',
      revision bigint NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
      CONSTRAINT sites_owner_slug_unique UNIQUE (user_id, slug),
      CONSTRAINT sites_slug_format_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*

  for (const template of packages) {
    const validationSchema = {
      sections: template.schema.sections.map(({ type, required, singleton, propsSchema }) => ({ type, required, singleton, propsSchema })),
      registration: { maxFields: template.schema.registration?.maxFields ?? 8 },
    };
    await database.query(
      "INSERT INTO public.site_template_schema_registry (template_id, template_version, content_schema_version, validation_schema) VALUES ($1, $2, $3, $4::jsonb)",
      [template.id, template.version, template.schemaVersion, JSON.stringify(validationSchema)]
    );

    // Diagnose publication validation before the trigger so failures identify
    // whether the schema contract, document envelope, or a section schema diverged.
    const publicationProbe = await database.query(`
      SELECT
        public.jsonb_template_schema_contract_is_valid($1::jsonb) AS schema_contract_valid,
        public.jsonb_numbers_are_js_finite($2::jsonb) AS document_numbers_finite,
        public.jsonb_within_template_limits($2::jsonb, 64, 50000) AS document_within_limits,
        public.jsonb_within_template_limits($2::jsonb->'metadata', 64, 50000) AS metadata_within_limits,
        public.validate_template_document($2::jsonb, $1::jsonb) AS document_valid,
        (
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'type', section.value->>'type',
            'matches', public.jsonb_matches_template_schema(
              section.value->'props',
              definition.value->'propsSchema'
            )
          ) ORDER BY section.ordinality)
          FROM pg_catalog.jsonb_array_elements($2::jsonb->'sections')
            WITH ORDINALITY AS section(value, ordinality)
          LEFT JOIN pg_catalog.jsonb_array_elements($1::jsonb->'sections')
            AS definition(value)
            ON definition.value->>'type' = section.value->>'type'
        ) AS section_results
    `, [JSON.stringify(validationSchema), JSON.stringify(template.document)]);
    if (publicationProbe.rows[0].document_valid !== true) {
      throw new Error("Publication validation probe failed for " + template.id + ": " +
        JSON.stringify(publicationProbe.rows[0]));
    }

    // Published rows are accepted only when the exact immutable schema exists
    // and the starter document validates. This is synthetic and remains local.
    await database.query(
      "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ($1, $2, $3, 'published', $4::jsonb)",
      [template.id, template.version, template.schemaVersion, JSON.stringify(template.document)]
    );

    const siteId = template.id === "tpl_biostudio_v1"
      ? "22222222-2222-4222-8222-222222222221"
      : "22222222-2222-4222-8222-222222222222";
    await insertSite(siteId, template, template.document);
    const saved = await saveDirect(siteId, template.document);
    if (saved.rows.length !== 1 || Number(saved.rows[0].revision) !== 1) {
      throw new Error("Valid starter document was not accepted for " + template.id);
    }
    checks += 1;

    // Stale revisions must not overwrite a newer saved document.
    const staleSave = await saveDirect(siteId, template.document, 0);
    if (staleSave.rows.length !== 0 || await revisionOf(siteId) !== 1) {
      throw new Error("Stale revision was not rejected for " + template.id);
    }
    checks += 1;

    // The RPC must not update another customer's site, even when called directly.
    const foreignSiteId = template.id === "tpl_biostudio_v1"
      ? "66666666-6666-4666-8666-666666666661"
      : "66666666-6666-4666-8666-666666666662";
    await database.query(
      "INSERT INTO public.sites (id, user_id, template_id, template_version, content_schema_version, draft_content, revision) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, 0)",
      [foreignSiteId, "99999999-9999-4999-8999-999999999999", template.id, template.version, template.schemaVersion, JSON.stringify(template.document)]
    );
    const foreignSave = await saveDirect(foreignSiteId, template.document);
    if (foreignSave.rows.length !== 0 || await revisionOf(foreignSiteId) !== 0) {
      throw new Error("Direct RPC modified another customer's site for " + template.id);
    }
    checks += 1;

    // JSON.parse in the TypeScript validator uses IEEE-754 binary64.
    // A huge exponent becomes Infinity and must fail the recursive JSON-value check.
    const metadataPrefix = Object.keys(template.document.metadata).length
      ? '"metadata":{"numericOverflow":1e400,'
      : '"metadata":{"numericOverflow":1e400';
    const overflowJson = JSON.stringify(template.document).replace(
      /"metadata":\s*\{/,
      metadataPrefix
    );
    if (overflowJson === JSON.stringify(template.document)) throw new Error("Could not inject overflow-number fixture");
    await expectRejected(template.id + ": non-finite JavaScript number", () => saveDirectJson(siteId, overflowJson, 1));
    if (await revisionOf(siteId) !== 1) throw new Error("Non-finite number changed the saved revision");

    const invalidCases = [];
    const extraRoot = clone(template.document);
    extraRoot.untrusted = true;
    invalidCases.push(["unknown root field", extraRoot]);

    const missingRequired = clone(template.document);
    const requiredType = template.schema.sections.find((section) => section.required)?.type;
    missingRequired.sections = missingRequired.sections.filter((section) => section.type !== requiredType);
    invalidCases.push(["missing required section", missingRequired]);

    const duplicateId = clone(template.document);
    duplicateId.sections[1].id = duplicateId.sections[0].id;
    invalidCases.push(["duplicate section ID", duplicateId]);

    const unknownSection = clone(template.document);
    unknownSection.sections.push({ id: "unknown_section", type: "not_registered", enabled: true, props: {} });
    invalidCases.push(["unknown section type", unknownSection]);

    const unknownProps = clone(template.document);
    unknownProps.sections[0].props.untrustedMarkup = "<script>blocked</script>";
    invalidCases.push(["unknown section property", unknownProps]);

    const unsafeUrl = clone(template.document);
    const urlPath = findUrlField(unsafeUrl);
    if (!urlPath) throw new Error("Expected a URL-like field in " + template.id + " starter document");
    setPath(unsafeUrl, urlPath, "javascript:alert(1)");
    invalidCases.push(["unsafe URL field", unsafeUrl]);

    const tooLongTitle = clone(template.document);
    tooLongTitle.site.title = "x".repeat(121);
    invalidCases.push(["site title maximum length", tooLongTitle]);

    const tooManyRegistrationFields = clone(template.document);
    tooManyRegistrationFields.registration.fields = Array.from(
      { length: (template.schema.registration?.maxFields ?? 8) + 1 },
      (_, index) => ({ id: "field_" + index })
    );
    invalidCases.push(["registration field limit", tooManyRegistrationFields]);

    const enumDocument = clone(template.document);
    let enumMutation;
    for (const definition of template.schema.sections) {
      const section = enumDocument.sections.find((item) => item.type === definition.type);
      if (!section) continue;
      const enumPath = findEnumPath(definition.propsSchema, section.props);
      if (enumPath) {
        setPath(section.props, enumPath, "__not_allowed__");
        enumMutation = true;
        break;
      }
    }
    if (enumMutation) invalidCases.push(["schema enum constraint", enumDocument]);

    const integerDefinition = template.schema.sections.find((section) =>
      section.type === "universal_form" && section.propsSchema.properties?.formVersion?.type === "integer"
    );
    if (integerDefinition) {
      const nonInteger = clone(template.document);
      nonInteger.sections.push({
        id: "rpc-universal-form",
        type: "universal_form",
        enabled: true,
        props: { ...integerDefinition.defaultProps, formVersion: 1.5 },
      });
      invalidCases.push(["integer schema type", nonInteger]);
    }

    const deepMetadata = clone(template.document);
    let deepValue = {};
    for (let depth = 0; depth < 66; depth += 1) deepValue = { child: deepValue };
    deepMetadata.metadata.depthProbe = deepValue;
    invalidCases.push(["metadata nesting limit", deepMetadata]);

    const badEnabled = clone(template.document);
    badEnabled.sections[0].enabled = "yes";
    invalidCases.push(["section enabled type", badEnabled]);

    const unicodeOverflow = clone(template.document);
    unicodeOverflow.site.title = "😀".repeat(61);
    invalidCases.push(["UTF-16 title length parity", unicodeOverflow]);

    for (let index = 0; index < invalidCases.length; index += 1) {
      const [label, invalidDocument] = invalidCases[index];
      const invalidSiteId = template.id === "tpl_biostudio_v1"
        ? "33333333-3333-4333-8333-" + String(index + 1).padStart(12, "0")
        : "44444444-4444-4444-8444-" + String(index + 1).padStart(12, "0");
      await insertSite(invalidSiteId, template, template.document);
      await expectRejected(template.id + ": " + label, () => saveDirect(invalidSiteId, invalidDocument));
      if (await revisionOf(invalidSiteId) !== 0) {
        throw new Error("Rejected direct RPC mutation changed revision for " + label);
      }
    }

    // An exact template-version lookup is mandatory; no schema fallback is allowed.
    const mismatchId = template.id === "tpl_biostudio_v1"
      ? "55555555-5555-4555-8555-555555555551"
      : "55555555-5555-4555-8555-555555555552";
    await insertSite(mismatchId, template, template.document);
    await database.query("UPDATE public.sites SET template_version = '9.9.9' WHERE id = $1::uuid", [mismatchId]);
    await expectRejected(template.id + ": missing exact schema version", () => saveDirect(mismatchId, template.document));
    if (await revisionOf(mismatchId) !== 0) throw new Error("Missing-schema save changed revision");
  }

  // A section's props member is part of the document envelope even when
  // its schema imposes no type or property constraints. Missing and JSON null
  // are distinct: SQL receives SQL NULL for a missing key and must reject it.
  const missingPropsDocument = clone(packages[0].document);
  delete missingPropsDocument.sections[0].props;
  const missingPropsSchema = {
    registration: { maxFields: packages[0].schema.registration?.maxFields ?? 8 },
    sections: packages[0].schema.sections.map((section, index) => ({
      type: section.type,
      required: section.required,
      singleton: section.singleton,
      propsSchema: index === 0 ? {} : section.propsSchema,
    })),
  };
  const missingPropsResult = await database.query(
    "SELECT public.validate_template_document($1::jsonb, $2::jsonb) AS valid",
    [JSON.stringify(missingPropsDocument), JSON.stringify(missingPropsSchema)]
  );
  if (missingPropsResult.rows[0].valid !== false) {
    throw new Error("PostgreSQL accepted a section with a missing props member");
  }
  checks += 1;

  // SQL enum behavior mirrors TypeScript scalar equality after binary64 parsing;
  // separately parsed object/array values never match.
  const enumParity = await database.query(`
    SELECT
      public.jsonb_matches_template_schema('"allowed"'::jsonb, '{"enum":["allowed"]}'::jsonb) AS scalar_match,
      public.jsonb_matches_template_schema('{"key":"value"}'::jsonb, '{"enum":[{"key":"value"}]}'::jsonb) AS object_match,
      public.jsonb_matches_template_schema('[1,2]'::jsonb, '{"enum":[[1,2]]}'::jsonb) AS array_match,
      public.jsonb_matches_template_schema('9007199254740993'::jsonb, '{"enum":[9007199254740992]}'::jsonb) AS rounded_number_match
  `);
  if (enumParity.rows[0].scalar_match !== true ||
      enumParity.rows[0].object_match !== false ||
      enumParity.rows[0].array_match !== false ||
      enumParity.rows[0].rounded_number_match !== true) {
    throw new Error("SQL enum behavior diverges from TypeScript scalar equality semantics");
  }
  checks += 4;

  // Match JavaScript Number parsing, Number.isInteger and relational bounds.
  // PostgreSQL numeric exactness alone would disagree at both decimal and
  // >2^53 integer boundaries.
  const numberParity = await database.query(`
    SELECT
      public.jsonb_matches_template_schema('0.10000000000000001'::jsonb, '{"type":"number","minimum":0.1}'::jsonb) AS rounded_minimum,
      public.jsonb_matches_template_schema('9007199254740993'::jsonb, '{"type":"integer"}'::jsonb) AS rounded_integer,
      public.jsonb_matches_template_schema('1e400'::jsonb, '{"type":"number"}'::jsonb) AS overflow_number
  `);
  if (numberParity.rows[0].rounded_minimum !== true ||
      numberParity.rows[0].rounded_integer !== true ||
      numberParity.rows[0].overflow_number !== false) {
    throw new Error("PostgreSQL number handling diverges from JavaScript binary64 semantics");
  }
  if (Number.isFinite(JSON.parse("1e400")) !== false ||
      Number("0.10000000000000001") !== Number("0.1") ||
      Number.isInteger(Number("9007199254740993")) !== true) {
    throw new Error("JavaScript numeric contract fixtures are invalid");
  }
  checks += 3;

  // Probe binary64 rounding at the safe-integer boundary, decimal ties,
  // negative zero, and exponent underflow. PostgreSQL jsonb preserves decimal
  // text; unlike JSON.parse, its numeric-to-float8 cast rejects underflow
  // instead of silently converting the original nonzero token to JavaScript 0.
  // Keep that SQL-only rejection explicit as a conservative fail-closed rule.
  const numericEdgeParity = await database.query(`
    SELECT
      public.jsonb_matches_template_schema('9007199254740993'::jsonb, '{"type":"number","minimum":9007199254740992}'::jsonb) AS rounded_minimum_boundary,
      public.jsonb_matches_template_schema('9007199254740992'::jsonb, '{"type":"number","maximum":9007199254740993}'::jsonb) AS rounded_maximum_boundary,
      public.jsonb_matches_template_schema('9007199254740994'::jsonb, '{"type":"number","maximum":9007199254740992}'::jsonb) AS beyond_rounded_boundary,
      public.jsonb_matches_template_schema('0.3'::jsonb, '{"type":"number","minimum":0.30000000000000004}'::jsonb) AS decimal_minimum_reject,
      public.jsonb_matches_template_schema('0.3'::jsonb, '{"type":"number","maximum":0.29999999999999999}'::jsonb) AS decimal_maximum_rounding,
      public.jsonb_matches_template_schema('1e-400'::jsonb, '{"type":"number","minimum":0}'::jsonb) AS exponent_underflow_reject,
      public.jsonb_matches_template_schema('-0'::jsonb, '{"type":"number","minimum":0,"maximum":0}'::jsonb) AS negative_zero_bounds,
      public.jsonb_matches_template_schema('1e20'::jsonb, '{"type":"integer"}'::jsonb) AS large_finite_integer
  `);
  const numericEdges = numericEdgeParity.rows[0];
  for (const key of ["rounded_minimum_boundary","rounded_maximum_boundary","decimal_maximum_rounding","negative_zero_bounds","large_finite_integer"]) {
    if (numericEdges[key] !== true) throw new Error("JavaScript binary64 acceptance diverged for " + key);
  }
  if (numericEdges.exponent_underflow_reject !== false) {
    throw new Error("PostgreSQL must fail closed on a nonzero JSON number that underflows during float8 conversion");
  }
  for (const key of ["beyond_rounded_boundary","decimal_minimum_reject"]) {
    if (numericEdges[key] !== false) throw new Error("JavaScript binary64 rejection diverged for " + key);
  }
  if (Number("9007199254740993") !== 9007199254740992 ||
      Number("0.29999999999999999") !== 0.3 ||
      Number("1e-400") !== 0 ||
      Number.isInteger(Number("1e20")) !== true) {
    throw new Error("JavaScript binary64 edge fixtures are invalid");
  }
  checks += 8;

  // Integer overflow must be rejected before any binary64 cast is evaluated.
  // Malformed and overflowing schema bounds must return false, never throw or
  // silently accept the document. Valid finite bounds remain supported.
  let deeplyNestedEnumValue = null;
  let deeplyNestedEnumValueAtLimit = null;
  let deeplyNestedSchema = { type: "string" };
  for (let depth = 0; depth < 65; depth += 1) {
    deeplyNestedSchema = { properties: { child: deeplyNestedSchema } };
  }
  const oversizedSchema = {
    registration: { maxFields: 8 },
    sections: [{ type: "probe", propsSchema: { enum: Array(50_000).fill(null) } }],
  };
  // The limits apply to the complete schema tree, including its envelope.
  // The enum value begins at depth 5, so 59 nested arrays put its leaf at 64.
  for (let depth = 0; depth < 65; depth += 1) {
    deeplyNestedEnumValue = [deeplyNestedEnumValue];
    if (depth < 59) deeplyNestedEnumValueAtLimit = [deeplyNestedEnumValueAtLimit];
  }
  // This fixture has eight schema/envelope nodes before enum entries.
  const tooManyEnumNodes = Array(49_993).fill(null);
  const enumNodeLimit = Array(49_992).fill(null);
  const numericSchemaSafety = await database.query(`
    SELECT
      public.jsonb_matches_template_schema('1e400'::jsonb, '{"type":"integer"}'::jsonb) AS integer_overflow,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","minimum":"0"}'::jsonb) AS minimum_string,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","maximum":"2"}'::jsonb) AS maximum_string,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","minimum":null}'::jsonb) AS minimum_null,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","maximum":null}'::jsonb) AS maximum_null,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","minimum":1e400}'::jsonb) AS minimum_overflow,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","maximum":1e400}'::jsonb) AS maximum_overflow,
      public.jsonb_matches_template_schema('"text"'::jsonb, '{"type":"string","minimum":1e400}'::jsonb) AS non_numeric_value_bad_bound,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"properties":{"optional":{"minimum":1e400}}}}]}'::jsonb) AS absent_optional_overflow_bound,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"properties":{"optional":{"maximum":2}}}}]}'::jsonb) AS absent_optional_valid_bound,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"default":{"minimum":"annotation"},"enum":[{"maximum":"annotation"}]}}]}'::jsonb) AS annotation_data_ignored,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"default":1e400}}]}'::jsonb) AS schema_annotation_overflow,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{}}],"vendorExtension":{"value":1e400}}'::jsonb) AS schema_extension_overflow,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":"8"},"sections":[]}'::jsonb) AS max_fields_string,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":1.5},"sections":[]}'::jsonb) AS max_fields_fraction,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":-1},"sections":[]}'::jsonb) AS max_fields_negative,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":1e400},"sections":[]}'::jsonb) AS max_fields_overflow,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[]}'::jsonb) AS max_fields_valid,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"hero","required":true,"singleton":true,"propsSchema":{"type":"object","properties":{"headline":{"type":"string","maxLength":100}},"required":["headline"],"additionalProperties":false}}]}'::jsonb) AS section_metadata_valid,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"type":"bogus"}}]}'::jsonb) AS unknown_type,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"properties":"bad"}}]}'::jsonb) AS malformed_properties,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"required":"x"}}]}'::jsonb) AS malformed_required,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"minItems":1.5}}]}'::jsonb) AS malformed_item_limit,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"additionalProperties":"false"}}]}'::jsonb) AS malformed_additional_properties,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"hero","propsSchema":"bad"}]}'::jsonb) AS malformed_section_props_schema,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"propsSchema":{}}]}'::jsonb) AS missing_section_type,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"","propsSchema":{}}]}'::jsonb) AS empty_section_type,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"hero","propsSchema":{}},{"type":"hero","propsSchema":{}}]}'::jsonb) AS duplicate_section_type,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"hero","propsSchema":{"enum":[1e400]}}]}'::jsonb) AS enum_overflow,
      public.jsonb_template_schema_contract_is_valid($1::jsonb) AS enum_too_deep,
      public.jsonb_template_schema_contract_is_valid($2::jsonb) AS enum_too_many_nodes,
      public.jsonb_template_schema_contract_is_valid($3::jsonb) AS enum_depth_at_limit,
      public.jsonb_template_schema_contract_is_valid($4::jsonb) AS enum_nodes_at_limit,
      public.jsonb_template_schema_contract_is_valid($5::jsonb) AS schema_too_deep,
      public.jsonb_template_schema_contract_is_valid($6::jsonb) AS schema_too_many_nodes,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","minimum":0,"maximum":2}'::jsonb) AS valid_bounds,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8}}'::jsonb) AS missing_sections,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":"invalid"}'::jsonb) AS scalar_sections
  `, [
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:{enum:[deeplyNestedEnumValue]}}]}),
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:{enum:[tooManyEnumNodes]}}]}),
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:{enum:[deeplyNestedEnumValueAtLimit]}}]}),
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:{enum:[enumNodeLimit]}}]}),
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:deeplyNestedSchema}]}),
    JSON.stringify(oversizedSchema),
  ]);
  const deeplyNestedFiniteJson = "[".repeat(256) + "1e400" + "]".repeat(256);
  const tooManyFiniteNodesJson = JSON.stringify(Array(50_000).fill(null));
  const finiteTraversalSafety = await database.query(
    "SELECT public.jsonb_numbers_are_js_finite($1::jsonb) AS too_deep, public.jsonb_numbers_are_js_finite($2::jsonb) AS too_many_nodes",
    [deeplyNestedFiniteJson, tooManyFiniteNodesJson]
  );
  if (finiteTraversalSafety.rows[0].too_deep !== false ||
      finiteTraversalSafety.rows[0].too_many_nodes !== false) {
    throw new Error("Finite-number traversal did not fail closed at the whole-JSON limits");
  }
  checks += 2;

  const numericSafety = numericSchemaSafety.rows[0];
  for (const key of [
    "integer_overflow",
    "minimum_string",
    "maximum_string",
    "minimum_null",
    "maximum_null",
    "minimum_overflow",
    "maximum_overflow",
    "non_numeric_value_bad_bound",
  ]) {
    if (numericSafety[key] !== false) {
      throw new Error("Unsafe numeric schema case was not rejected: " + key);
    }
  }
  if (numericSafety.absent_optional_overflow_bound !== false) {
    throw new Error("Overflowing bounds in an absent optional schema property were accepted");
  }
  if (numericSafety.absent_optional_valid_bound !== true) {
    throw new Error("Valid bounds in an absent optional schema property were rejected");
  }
  if (numericSafety.annotation_data_ignored !== true) {
    throw new Error("Default or enum instance data was incorrectly interpreted as nested schema");
  }
  if (numericSafety.schema_annotation_overflow !== false || numericSafety.schema_extension_overflow !== false) {
    throw new Error("Non-finite numbers in schema instance data or extension fields were accepted");
  }
  if (numericSafety.enum_depth_at_limit !== true || numericSafety.enum_nodes_at_limit !== true) {
    throw new Error("Schema enum JSON values at the documented depth/node limits were rejected");
  }
  if (numericSafety.schema_too_deep !== false || numericSafety.schema_too_many_nodes !== false) {
    throw new Error("Oversized template schema trees were not rejected before recursive traversal");
  }
  if (numericSafety.valid_bounds !== true || numericSafety.max_fields_valid !== true || numericSafety.section_metadata_valid !== true) {
    throw new Error("Valid finite schema constraints or section metadata were rejected");
  }
  if (numericSafety.missing_sections !== false || numericSafety.scalar_sections !== false) {
    throw new Error("Malformed top-level schema sections were not rejected safely");
  }
  for (const key of ["max_fields_string","max_fields_fraction","max_fields_negative","max_fields_overflow","unknown_type","malformed_properties","malformed_required","malformed_item_limit","malformed_additional_properties","malformed_section_props_schema","missing_section_type","empty_section_type","duplicate_section_type","enum_overflow","enum_too_deep","enum_too_many_nodes"]) {
    if (numericSafety[key] !== false) throw new Error("Malformed schema contract was accepted: " + key);
  }
  checks += 38;

  await expectRejected("immutable schema update", () =>
    database.exec("UPDATE public.site_template_schema_registry SET validation_schema = '{}'::jsonb WHERE template_id = 'tpl_biostudio_v1'")
  );
  await expectRejected("immutable schema delete", () =>
    database.exec("DELETE FROM public.site_template_schema_registry WHERE template_id = 'tpl_biostudio_v1'")
  );

  await expectRejected("publishing without a valid schema-backed starter", async () => {
    await database.query(
      "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ('invalid_template', '1.0.0', 1, 'published', '{}'::jsonb)"
    );
  });

  await database.query(
    "INSERT INTO public.site_template_schema_registry (template_id, template_version, content_schema_version, validation_schema) VALUES ('invalid_schema_probe', '1.0.0', 1, $1::jsonb)",
    [JSON.stringify({ registration: { maxFields: 8 }, sections: [{ type: "probe", propsSchema: { type: "unsupported" } }] })]
  );
  await expectRejected("publishing with a malformed registered schema", async () => {
    await database.query(
      "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ('invalid_schema_probe', '1.0.0', 1, 'published', '{}'::jsonb)"
    );
  });

  // Customer-facing RPCs must use the database publication registry, and
  // authenticated roles must have no direct table-write or registry access.
  const access = await database.query(`
    SELECT
      pg_catalog.has_table_privilege('authenticated', 'public.sites', 'SELECT') AS site_select,
      pg_catalog.has_table_privilege('authenticated', 'public.sites', 'INSERT') AS site_insert,
      pg_catalog.has_table_privilege('authenticated', 'public.sites', 'UPDATE') AS site_update,
      pg_catalog.has_table_privilege('authenticated', 'public.sites', 'DELETE') AS site_delete,
      pg_catalog.has_table_privilege('authenticated', 'public.site_template_registry', 'SELECT') AS template_registry_select,
      pg_catalog.has_table_privilege('authenticated', 'public.site_template_registry', 'INSERT') AS template_registry_insert,
      pg_catalog.has_table_privilege('authenticated', 'public.site_template_registry', 'UPDATE') AS template_registry_update,
      pg_catalog.has_table_privilege('authenticated', 'public.site_template_registry', 'DELETE') AS template_registry_delete,
      pg_catalog.has_table_privilege('authenticated', 'public.site_template_schema_registry', 'SELECT') AS schema_registry_select,
      pg_catalog.has_table_privilege('authenticated', 'public.site_template_schema_registry', 'INSERT') AS schema_registry_insert,
      pg_catalog.has_table_privilege('authenticated', 'public.site_template_schema_registry', 'UPDATE') AS schema_registry_update,
      pg_catalog.has_table_privilege('authenticated', 'public.site_template_schema_registry', 'DELETE') AS schema_registry_delete,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'INSERT') AS service_template_insert,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_schema_registry', 'INSERT') AS service_schema_insert,
      pg_catalog.has_function_privilege('anon', 'public.is_safe_customer_url(text)', 'EXECUTE') AS anon_url_validator,
      pg_catalog.has_function_privilege('authenticated', 'public.is_safe_customer_url(text)', 'EXECUTE') AS authenticated_url_validator,
      pg_catalog.has_function_privilege('authenticated', 'public.utf16_code_units(text)', 'EXECUTE') AS authenticated_utf16_helper,
      pg_catalog.has_function_privilege('authenticated', 'public.jsonb_number_is_js_finite(jsonb)', 'EXECUTE') AS authenticated_finite_scalar_helper,
      pg_catalog.has_function_privilege('authenticated', 'public.jsonb_numbers_are_js_finite(jsonb)', 'EXECUTE') AS authenticated_finite_tree_helper,
      pg_catalog.has_function_privilege('authenticated', 'public.jsonb_number_is_nonnegative_int32(jsonb)', 'EXECUTE') AS authenticated_integer_helper,
      pg_catalog.has_function_privilege('authenticated', 'public.jsonb_within_template_limits(jsonb,integer,integer)', 'EXECUTE') AS authenticated_limits_helper,
      pg_catalog.has_function_privilege('authenticated', 'public.jsonb_matches_template_schema(jsonb,jsonb)', 'EXECUTE') AS authenticated_match_helper,
      pg_catalog.has_function_privilege('authenticated', 'public.jsonb_template_schema_contract_is_valid(jsonb)', 'EXECUTE') AS authenticated_contract_helper,
      pg_catalog.has_function_privilege('authenticated', 'public.validate_template_document(jsonb,jsonb)', 'EXECUTE') AS authenticated_document_helper,
      pg_catalog.has_function_privilege('anon', 'public.save_site_draft(uuid,bigint,jsonb,integer)', 'EXECUTE') AS anon_save,
      pg_catalog.has_function_privilege('authenticated', 'public.save_site_draft(uuid,bigint,jsonb,integer)', 'EXECUTE') AS authenticated_save,
      pg_catalog.has_function_privilege('anon', 'public.create_site_draft(text,text,text)', 'EXECUTE') AS anon_create,
      pg_catalog.has_function_privilege('authenticated', 'public.create_site_draft(text,text,text)', 'EXECUTE') AS authenticated_create,
      pg_catalog.to_regprocedure('public.create_site_draft(text,text,text,text,integer,jsonb)') IS NULL AS caller_supplied_create_removed
  `);
  if (!/AND registry\.publication_status = 'published'\s+-- Serialize creation against concurrent publication changes to this row\.\s+FOR SHARE;/m.test(siteSlugMigration)) {
    throw new Error("Site creation does not lock the published template row against concurrent publication changes");
  }
  const grants = access.rows[0];
  if (grants.site_select !== true || grants.site_insert !== false || grants.site_update !== false ||
      grants.site_delete !== false || grants.template_registry_select !== false ||
      grants.template_registry_insert !== false || grants.template_registry_update !== false ||
      grants.template_registry_delete !== false || grants.schema_registry_select !== false ||
      grants.schema_registry_insert !== false || grants.schema_registry_update !== false ||
      grants.schema_registry_delete !== false || grants.service_template_insert !== true ||
      grants.service_schema_insert !== true || grants.anon_url_validator !== false ||
      grants.authenticated_url_validator !== false || grants.authenticated_utf16_helper !== false ||
      grants.authenticated_finite_scalar_helper !== false || grants.authenticated_finite_tree_helper !== false ||
      grants.authenticated_integer_helper !== false || grants.authenticated_limits_helper !== false ||
      grants.authenticated_match_helper !== false || grants.authenticated_contract_helper !== false ||
      grants.authenticated_document_helper !== false || grants.anon_save !== false ||
      grants.authenticated_save !== true ||
      grants.anon_create !== false || grants.authenticated_create !== true ||
      grants.caller_supplied_create_removed !== true) {
    throw new Error("Final database table/function permissions do not match the customer write boundary: " + JSON.stringify(grants));
  }
  checks += 29;
  checks += 1;

  const created = await createDirect("Created through trusted RPC", "created-bio", packages[0].id);
  if (created.rows.length !== 1 || created.rows[0].template_version !== packages[0].version ||
      Number(created.rows[0].content_schema_version) !== packages[0].schemaVersion ||
      Number(created.rows[0].revision) !== 0) {
    throw new Error("Trusted site-creation RPC did not use the published registry contract");
  }
  const createdStored = await database.query(
    "SELECT draft_content = $2::jsonb AS starter_matches FROM public.sites WHERE id = $1::uuid",
    [created.rows[0].id, JSON.stringify(packages[0].document)]
  );
  if (createdStored.rows[0]?.starter_matches !== true) {
    throw new Error("Trusted site-creation RPC did not copy the authoritative published starter document");
  }
  checks += 2;

  await database.query(
    "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ('tpl_unpublished_probe', '1.0.0', 1, 'unpublished', '{}'::jsonb)"
  );
  await expectRejected("creating a site from an unpublished template", () =>
    createDirect("Unpublished", "unpublished-probe", "tpl_unpublished_probe")
  );
  await expectRejected("creating a site from an unknown template", () =>
    createDirect("Unknown", "unknown-probe", "tpl_missing_probe")
  );
  await expectRejected("creating a site with a 65-character slug", () =>
    createDirect("Long slug", "x".repeat(65), packages[0].id)
  );

  const ownedSiteId = "22222222-2222-4222-8222-222222222221";
  const foreignSiteId = "66666666-6666-4666-8666-666666666661";
  const visibility = await authenticatedQuery(
    "SELECT pg_catalog.count(*)::integer AS visible FROM public.sites WHERE id = $1::uuid OR id = $2::uuid",
    [ownedSiteId, foreignSiteId]
  );
  if (visibility.rows[0].visible !== 1) throw new Error("Authenticated site reads escaped owner-scoped row security");
  checks += 1;

  await expectRejected("authenticated direct site update", () =>
    authenticatedQuery("UPDATE public.sites SET revision = revision + 1 WHERE id = $1::uuid", [ownedSiteId])
  );
  await expectRejected("authenticated direct site insert", () =>
    authenticatedQuery(
      "INSERT INTO public.sites (user_id, name, slug, template_id, template_version, content_schema_version, draft_content) VALUES ($1::uuid, 'Direct', 'direct-insert', 'tpl_biostudio_v1', '1.0.0', 1, '{}'::jsonb)",
      [userId]
    )
  );
  await expectRejected("authenticated direct site delete", () =>
    authenticatedQuery("DELETE FROM public.sites WHERE id = $1::uuid", [ownedSiteId])
  );
  await expectRejected("authenticated template registry read", () =>
    authenticatedQuery("SELECT * FROM public.site_template_registry")
  );
  await expectRejected("authenticated schema registry read", () =>
    authenticatedQuery("SELECT * FROM public.site_template_schema_registry")
  );

  process.stdout.write(
    "PostgreSQL template schema contract v1: " + checks +
    " rejection/acceptance checks passed in PGlite for both templates; site creation, draft RPCs, permission boundaries, and immutable schema checks passed.\n"
  );
} finally {
  await database.close();
}
)
    );
    ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
    CREATE POLICY sites_select_own ON public.sites
      FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
    CREATE POLICY sites_insert_own ON public.sites
      FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
    CREATE POLICY sites_update_own ON public.sites
      FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
      WITH CHECK ((SELECT auth.uid()) = user_id);
    CREATE POLICY sites_delete_own ON public.sites
      FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.sites TO authenticated;
  `);

  await database.exec(secureDraftWritesMigration);
  await database.exec(secureSiteCreationMigration);
  await database.exec(templateRegistryMigration);
  await database.exec(boundDraftWritesMigration);
  await database.exec(siteSlugMigration);
  await database.exec(restrictSiteDeletesMigration);
  await database.exec(urlMigration);
  await database.exec(validationMigration);

  for (const template of packages) {
    const validationSchema = {
      sections: template.schema.sections.map(({ type, required, singleton, propsSchema }) => ({ type, required, singleton, propsSchema })),
      registration: { maxFields: template.schema.registration?.maxFields ?? 8 },
    };
    await database.query(
      "INSERT INTO public.site_template_schema_registry (template_id, template_version, content_schema_version, validation_schema) VALUES ($1, $2, $3, $4::jsonb)",
      [template.id, template.version, template.schemaVersion, JSON.stringify(validationSchema)]
    );

    // Diagnose publication validation before the trigger so failures identify
    // whether the schema contract, document envelope, or a section schema diverged.
    const publicationProbe = await database.query(`
      SELECT
        public.jsonb_template_schema_contract_is_valid($1::jsonb) AS schema_contract_valid,
        public.jsonb_numbers_are_js_finite($2::jsonb) AS document_numbers_finite,
        public.jsonb_within_template_limits($2::jsonb, 64, 50000) AS document_within_limits,
        public.jsonb_within_template_limits($2::jsonb->'metadata', 64, 50000) AS metadata_within_limits,
        public.validate_template_document($2::jsonb, $1::jsonb) AS document_valid,
        (
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'type', section.value->>'type',
            'matches', public.jsonb_matches_template_schema(
              section.value->'props',
              definition.value->'propsSchema'
            )
          ) ORDER BY section.ordinality)
          FROM pg_catalog.jsonb_array_elements($2::jsonb->'sections')
            WITH ORDINALITY AS section(value, ordinality)
          LEFT JOIN pg_catalog.jsonb_array_elements($1::jsonb->'sections')
            AS definition(value)
            ON definition.value->>'type' = section.value->>'type'
        ) AS section_results
    `, [JSON.stringify(validationSchema), JSON.stringify(template.document)]);
    if (publicationProbe.rows[0].document_valid !== true) {
      throw new Error("Publication validation probe failed for " + template.id + ": " +
        JSON.stringify(publicationProbe.rows[0]));
    }

    // Published rows are accepted only when the exact immutable schema exists
    // and the starter document validates. This is synthetic and remains local.
    await database.query(
      "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ($1, $2, $3, 'published', $4::jsonb)",
      [template.id, template.version, template.schemaVersion, JSON.stringify(template.document)]
    );

    const siteId = template.id === "tpl_biostudio_v1"
      ? "22222222-2222-4222-8222-222222222221"
      : "22222222-2222-4222-8222-222222222222";
    await insertSite(siteId, template, template.document);
    const saved = await saveDirect(siteId, template.document);
    if (saved.rows.length !== 1 || Number(saved.rows[0].revision) !== 1) {
      throw new Error("Valid starter document was not accepted for " + template.id);
    }
    checks += 1;

    // Stale revisions must not overwrite a newer saved document.
    const staleSave = await saveDirect(siteId, template.document, 0);
    if (staleSave.rows.length !== 0 || await revisionOf(siteId) !== 1) {
      throw new Error("Stale revision was not rejected for " + template.id);
    }
    checks += 1;

    // The RPC must not update another customer's site, even when called directly.
    const foreignSiteId = template.id === "tpl_biostudio_v1"
      ? "66666666-6666-4666-8666-666666666661"
      : "66666666-6666-4666-8666-666666666662";
    await database.query(
      "INSERT INTO public.sites (id, user_id, template_id, template_version, content_schema_version, draft_content, revision) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, 0)",
      [foreignSiteId, "99999999-9999-4999-8999-999999999999", template.id, template.version, template.schemaVersion, JSON.stringify(template.document)]
    );
    const foreignSave = await saveDirect(foreignSiteId, template.document);
    if (foreignSave.rows.length !== 0 || await revisionOf(foreignSiteId) !== 0) {
      throw new Error("Direct RPC modified another customer's site for " + template.id);
    }
    checks += 1;

    // JSON.parse in the TypeScript validator uses IEEE-754 binary64.
    // A huge exponent becomes Infinity and must fail the recursive JSON-value check.
    const metadataPrefix = Object.keys(template.document.metadata).length
      ? '"metadata":{"numericOverflow":1e400,'
      : '"metadata":{"numericOverflow":1e400';
    const overflowJson = JSON.stringify(template.document).replace(
      /"metadata":\s*\{/,
      metadataPrefix
    );
    if (overflowJson === JSON.stringify(template.document)) throw new Error("Could not inject overflow-number fixture");
    await expectRejected(template.id + ": non-finite JavaScript number", () => saveDirectJson(siteId, overflowJson, 1));
    if (await revisionOf(siteId) !== 1) throw new Error("Non-finite number changed the saved revision");

    const invalidCases = [];
    const extraRoot = clone(template.document);
    extraRoot.untrusted = true;
    invalidCases.push(["unknown root field", extraRoot]);

    const missingRequired = clone(template.document);
    const requiredType = template.schema.sections.find((section) => section.required)?.type;
    missingRequired.sections = missingRequired.sections.filter((section) => section.type !== requiredType);
    invalidCases.push(["missing required section", missingRequired]);

    const duplicateId = clone(template.document);
    duplicateId.sections[1].id = duplicateId.sections[0].id;
    invalidCases.push(["duplicate section ID", duplicateId]);

    const unknownSection = clone(template.document);
    unknownSection.sections.push({ id: "unknown_section", type: "not_registered", enabled: true, props: {} });
    invalidCases.push(["unknown section type", unknownSection]);

    const unknownProps = clone(template.document);
    unknownProps.sections[0].props.untrustedMarkup = "<script>blocked</script>";
    invalidCases.push(["unknown section property", unknownProps]);

    const unsafeUrl = clone(template.document);
    const urlPath = findUrlField(unsafeUrl);
    if (!urlPath) throw new Error("Expected a URL-like field in " + template.id + " starter document");
    setPath(unsafeUrl, urlPath, "javascript:alert(1)");
    invalidCases.push(["unsafe URL field", unsafeUrl]);

    const tooLongTitle = clone(template.document);
    tooLongTitle.site.title = "x".repeat(121);
    invalidCases.push(["site title maximum length", tooLongTitle]);

    const tooManyRegistrationFields = clone(template.document);
    tooManyRegistrationFields.registration.fields = Array.from(
      { length: (template.schema.registration?.maxFields ?? 8) + 1 },
      (_, index) => ({ id: "field_" + index })
    );
    invalidCases.push(["registration field limit", tooManyRegistrationFields]);

    const enumDocument = clone(template.document);
    let enumMutation;
    for (const definition of template.schema.sections) {
      const section = enumDocument.sections.find((item) => item.type === definition.type);
      if (!section) continue;
      const enumPath = findEnumPath(definition.propsSchema, section.props);
      if (enumPath) {
        setPath(section.props, enumPath, "__not_allowed__");
        enumMutation = true;
        break;
      }
    }
    if (enumMutation) invalidCases.push(["schema enum constraint", enumDocument]);

    const integerDefinition = template.schema.sections.find((section) =>
      section.type === "universal_form" && section.propsSchema.properties?.formVersion?.type === "integer"
    );
    if (integerDefinition) {
      const nonInteger = clone(template.document);
      nonInteger.sections.push({
        id: "rpc-universal-form",
        type: "universal_form",
        enabled: true,
        props: { ...integerDefinition.defaultProps, formVersion: 1.5 },
      });
      invalidCases.push(["integer schema type", nonInteger]);
    }

    const deepMetadata = clone(template.document);
    let deepValue = {};
    for (let depth = 0; depth < 66; depth += 1) deepValue = { child: deepValue };
    deepMetadata.metadata.depthProbe = deepValue;
    invalidCases.push(["metadata nesting limit", deepMetadata]);

    const badEnabled = clone(template.document);
    badEnabled.sections[0].enabled = "yes";
    invalidCases.push(["section enabled type", badEnabled]);

    const unicodeOverflow = clone(template.document);
    unicodeOverflow.site.title = "😀".repeat(61);
    invalidCases.push(["UTF-16 title length parity", unicodeOverflow]);

    for (let index = 0; index < invalidCases.length; index += 1) {
      const [label, invalidDocument] = invalidCases[index];
      const invalidSiteId = template.id === "tpl_biostudio_v1"
        ? "33333333-3333-4333-8333-" + String(index + 1).padStart(12, "0")
        : "44444444-4444-4444-8444-" + String(index + 1).padStart(12, "0");
      await insertSite(invalidSiteId, template, template.document);
      await expectRejected(template.id + ": " + label, () => saveDirect(invalidSiteId, invalidDocument));
      if (await revisionOf(invalidSiteId) !== 0) {
        throw new Error("Rejected direct RPC mutation changed revision for " + label);
      }
    }

    // An exact template-version lookup is mandatory; no schema fallback is allowed.
    const mismatchId = template.id === "tpl_biostudio_v1"
      ? "55555555-5555-4555-8555-555555555551"
      : "55555555-5555-4555-8555-555555555552";
    await insertSite(mismatchId, template, template.document);
    await database.query("UPDATE public.sites SET template_version = '9.9.9' WHERE id = $1::uuid", [mismatchId]);
    await expectRejected(template.id + ": missing exact schema version", () => saveDirect(mismatchId, template.document));
    if (await revisionOf(mismatchId) !== 0) throw new Error("Missing-schema save changed revision");
  }

  // A section's props member is part of the document envelope even when
  // its schema imposes no type or property constraints. Missing and JSON null
  // are distinct: SQL receives SQL NULL for a missing key and must reject it.
  const missingPropsDocument = clone(packages[0].document);
  delete missingPropsDocument.sections[0].props;
  const missingPropsSchema = {
    registration: { maxFields: packages[0].schema.registration?.maxFields ?? 8 },
    sections: packages[0].schema.sections.map((section, index) => ({
      type: section.type,
      required: section.required,
      singleton: section.singleton,
      propsSchema: index === 0 ? {} : section.propsSchema,
    })),
  };
  const missingPropsResult = await database.query(
    "SELECT public.validate_template_document($1::jsonb, $2::jsonb) AS valid",
    [JSON.stringify(missingPropsDocument), JSON.stringify(missingPropsSchema)]
  );
  if (missingPropsResult.rows[0].valid !== false) {
    throw new Error("PostgreSQL accepted a section with a missing props member");
  }
  checks += 1;

  // SQL enum behavior mirrors TypeScript scalar equality after binary64 parsing;
  // separately parsed object/array values never match.
  const enumParity = await database.query(`
    SELECT
      public.jsonb_matches_template_schema('"allowed"'::jsonb, '{"enum":["allowed"]}'::jsonb) AS scalar_match,
      public.jsonb_matches_template_schema('{"key":"value"}'::jsonb, '{"enum":[{"key":"value"}]}'::jsonb) AS object_match,
      public.jsonb_matches_template_schema('[1,2]'::jsonb, '{"enum":[[1,2]]}'::jsonb) AS array_match,
      public.jsonb_matches_template_schema('9007199254740993'::jsonb, '{"enum":[9007199254740992]}'::jsonb) AS rounded_number_match
  `);
  if (enumParity.rows[0].scalar_match !== true ||
      enumParity.rows[0].object_match !== false ||
      enumParity.rows[0].array_match !== false ||
      enumParity.rows[0].rounded_number_match !== true) {
    throw new Error("SQL enum behavior diverges from TypeScript scalar equality semantics");
  }
  checks += 4;

  // Match JavaScript Number parsing, Number.isInteger and relational bounds.
  // PostgreSQL numeric exactness alone would disagree at both decimal and
  // >2^53 integer boundaries.
  const numberParity = await database.query(`
    SELECT
      public.jsonb_matches_template_schema('0.10000000000000001'::jsonb, '{"type":"number","minimum":0.1}'::jsonb) AS rounded_minimum,
      public.jsonb_matches_template_schema('9007199254740993'::jsonb, '{"type":"integer"}'::jsonb) AS rounded_integer,
      public.jsonb_matches_template_schema('1e400'::jsonb, '{"type":"number"}'::jsonb) AS overflow_number
  `);
  if (numberParity.rows[0].rounded_minimum !== true ||
      numberParity.rows[0].rounded_integer !== true ||
      numberParity.rows[0].overflow_number !== false) {
    throw new Error("PostgreSQL number handling diverges from JavaScript binary64 semantics");
  }
  if (Number.isFinite(JSON.parse("1e400")) !== false ||
      Number("0.10000000000000001") !== Number("0.1") ||
      Number.isInteger(Number("9007199254740993")) !== true) {
    throw new Error("JavaScript numeric contract fixtures are invalid");
  }
  checks += 3;

  // Probe binary64 rounding at the safe-integer boundary, decimal ties,
  // negative zero, and exponent underflow. PostgreSQL jsonb preserves decimal
  // text; unlike JSON.parse, its numeric-to-float8 cast rejects underflow
  // instead of silently converting the original nonzero token to JavaScript 0.
  // Keep that SQL-only rejection explicit as a conservative fail-closed rule.
  const numericEdgeParity = await database.query(`
    SELECT
      public.jsonb_matches_template_schema('9007199254740993'::jsonb, '{"type":"number","minimum":9007199254740992}'::jsonb) AS rounded_minimum_boundary,
      public.jsonb_matches_template_schema('9007199254740992'::jsonb, '{"type":"number","maximum":9007199254740993}'::jsonb) AS rounded_maximum_boundary,
      public.jsonb_matches_template_schema('9007199254740994'::jsonb, '{"type":"number","maximum":9007199254740992}'::jsonb) AS beyond_rounded_boundary,
      public.jsonb_matches_template_schema('0.3'::jsonb, '{"type":"number","minimum":0.30000000000000004}'::jsonb) AS decimal_minimum_reject,
      public.jsonb_matches_template_schema('0.3'::jsonb, '{"type":"number","maximum":0.29999999999999999}'::jsonb) AS decimal_maximum_rounding,
      public.jsonb_matches_template_schema('1e-400'::jsonb, '{"type":"number","minimum":0}'::jsonb) AS exponent_underflow_reject,
      public.jsonb_matches_template_schema('-0'::jsonb, '{"type":"number","minimum":0,"maximum":0}'::jsonb) AS negative_zero_bounds,
      public.jsonb_matches_template_schema('1e20'::jsonb, '{"type":"integer"}'::jsonb) AS large_finite_integer
  `);
  const numericEdges = numericEdgeParity.rows[0];
  for (const key of ["rounded_minimum_boundary","rounded_maximum_boundary","decimal_maximum_rounding","negative_zero_bounds","large_finite_integer"]) {
    if (numericEdges[key] !== true) throw new Error("JavaScript binary64 acceptance diverged for " + key);
  }
  if (numericEdges.exponent_underflow_reject !== false) {
    throw new Error("PostgreSQL must fail closed on a nonzero JSON number that underflows during float8 conversion");
  }
  for (const key of ["beyond_rounded_boundary","decimal_minimum_reject"]) {
    if (numericEdges[key] !== false) throw new Error("JavaScript binary64 rejection diverged for " + key);
  }
  if (Number("9007199254740993") !== 9007199254740992 ||
      Number("0.29999999999999999") !== 0.3 ||
      Number("1e-400") !== 0 ||
      Number.isInteger(Number("1e20")) !== true) {
    throw new Error("JavaScript binary64 edge fixtures are invalid");
  }
  checks += 8;

  // Integer overflow must be rejected before any binary64 cast is evaluated.
  // Malformed and overflowing schema bounds must return false, never throw or
  // silently accept the document. Valid finite bounds remain supported.
  let deeplyNestedEnumValue = null;
  let deeplyNestedEnumValueAtLimit = null;
  let deeplyNestedSchema = { type: "string" };
  for (let depth = 0; depth < 65; depth += 1) {
    deeplyNestedSchema = { properties: { child: deeplyNestedSchema } };
  }
  const oversizedSchema = {
    registration: { maxFields: 8 },
    sections: [{ type: "probe", propsSchema: { enum: Array(50_000).fill(null) } }],
  };
  // The limits apply to the complete schema tree, including its envelope.
  // The enum value begins at depth 5, so 59 nested arrays put its leaf at 64.
  for (let depth = 0; depth < 65; depth += 1) {
    deeplyNestedEnumValue = [deeplyNestedEnumValue];
    if (depth < 59) deeplyNestedEnumValueAtLimit = [deeplyNestedEnumValueAtLimit];
  }
  // This fixture has eight schema/envelope nodes before enum entries.
  const tooManyEnumNodes = Array(49_993).fill(null);
  const enumNodeLimit = Array(49_992).fill(null);
  const numericSchemaSafety = await database.query(`
    SELECT
      public.jsonb_matches_template_schema('1e400'::jsonb, '{"type":"integer"}'::jsonb) AS integer_overflow,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","minimum":"0"}'::jsonb) AS minimum_string,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","maximum":"2"}'::jsonb) AS maximum_string,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","minimum":null}'::jsonb) AS minimum_null,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","maximum":null}'::jsonb) AS maximum_null,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","minimum":1e400}'::jsonb) AS minimum_overflow,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","maximum":1e400}'::jsonb) AS maximum_overflow,
      public.jsonb_matches_template_schema('"text"'::jsonb, '{"type":"string","minimum":1e400}'::jsonb) AS non_numeric_value_bad_bound,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"properties":{"optional":{"minimum":1e400}}}}]}'::jsonb) AS absent_optional_overflow_bound,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"properties":{"optional":{"maximum":2}}}}]}'::jsonb) AS absent_optional_valid_bound,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"default":{"minimum":"annotation"},"enum":[{"maximum":"annotation"}]}}]}'::jsonb) AS annotation_data_ignored,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"default":1e400}}]}'::jsonb) AS schema_annotation_overflow,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{}}],"vendorExtension":{"value":1e400}}'::jsonb) AS schema_extension_overflow,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":"8"},"sections":[]}'::jsonb) AS max_fields_string,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":1.5},"sections":[]}'::jsonb) AS max_fields_fraction,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":-1},"sections":[]}'::jsonb) AS max_fields_negative,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":1e400},"sections":[]}'::jsonb) AS max_fields_overflow,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[]}'::jsonb) AS max_fields_valid,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"hero","required":true,"singleton":true,"propsSchema":{"type":"object","properties":{"headline":{"type":"string","maxLength":100}},"required":["headline"],"additionalProperties":false}}]}'::jsonb) AS section_metadata_valid,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"type":"bogus"}}]}'::jsonb) AS unknown_type,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"properties":"bad"}}]}'::jsonb) AS malformed_properties,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"required":"x"}}]}'::jsonb) AS malformed_required,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"minItems":1.5}}]}'::jsonb) AS malformed_item_limit,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"probe","propsSchema":{"additionalProperties":"false"}}]}'::jsonb) AS malformed_additional_properties,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"hero","propsSchema":"bad"}]}'::jsonb) AS malformed_section_props_schema,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"propsSchema":{}}]}'::jsonb) AS missing_section_type,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"","propsSchema":{}}]}'::jsonb) AS empty_section_type,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"hero","propsSchema":{}},{"type":"hero","propsSchema":{}}]}'::jsonb) AS duplicate_section_type,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":[{"type":"hero","propsSchema":{"enum":[1e400]}}]}'::jsonb) AS enum_overflow,
      public.jsonb_template_schema_contract_is_valid($1::jsonb) AS enum_too_deep,
      public.jsonb_template_schema_contract_is_valid($2::jsonb) AS enum_too_many_nodes,
      public.jsonb_template_schema_contract_is_valid($3::jsonb) AS enum_depth_at_limit,
      public.jsonb_template_schema_contract_is_valid($4::jsonb) AS enum_nodes_at_limit,
      public.jsonb_template_schema_contract_is_valid($5::jsonb) AS schema_too_deep,
      public.jsonb_template_schema_contract_is_valid($6::jsonb) AS schema_too_many_nodes,
      public.jsonb_matches_template_schema('1'::jsonb, '{"type":"number","minimum":0,"maximum":2}'::jsonb) AS valid_bounds,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8}}'::jsonb) AS missing_sections,
      public.jsonb_template_schema_contract_is_valid('{"registration":{"maxFields":8},"sections":"invalid"}'::jsonb) AS scalar_sections
  `, [
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:{enum:[deeplyNestedEnumValue]}}]}),
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:{enum:[tooManyEnumNodes]}}]}),
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:{enum:[deeplyNestedEnumValueAtLimit]}}]}),
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:{enum:[enumNodeLimit]}}]}),
    JSON.stringify({registration:{maxFields:8},sections:[{type:"probe",propsSchema:deeplyNestedSchema}]}),
    JSON.stringify(oversizedSchema),
  ]);
  const numericSafety = numericSchemaSafety.rows[0];
  for (const key of [
    "integer_overflow",
    "minimum_string",
    "maximum_string",
    "minimum_null",
    "maximum_null",
    "minimum_overflow",
    "maximum_overflow",
    "non_numeric_value_bad_bound",
  ]) {
    if (numericSafety[key] !== false) {
      throw new Error("Unsafe numeric schema case was not rejected: " + key);
    }
  }
  if (numericSafety.absent_optional_overflow_bound !== false) {
    throw new Error("Overflowing bounds in an absent optional schema property were accepted");
  }
  if (numericSafety.absent_optional_valid_bound !== true) {
    throw new Error("Valid bounds in an absent optional schema property were rejected");
  }
  if (numericSafety.annotation_data_ignored !== true) {
    throw new Error("Default or enum instance data was incorrectly interpreted as nested schema");
  }
  if (numericSafety.schema_annotation_overflow !== false || numericSafety.schema_extension_overflow !== false) {
    throw new Error("Non-finite numbers in schema instance data or extension fields were accepted");
  }
  if (numericSafety.enum_depth_at_limit !== true || numericSafety.enum_nodes_at_limit !== true) {
    throw new Error("Schema enum JSON values at the documented depth/node limits were rejected");
  }
  if (numericSafety.schema_too_deep !== false || numericSafety.schema_too_many_nodes !== false) {
    throw new Error("Oversized template schema trees were not rejected before recursive traversal");
  }
  if (numericSafety.valid_bounds !== true || numericSafety.max_fields_valid !== true || numericSafety.section_metadata_valid !== true) {
    throw new Error("Valid finite schema constraints or section metadata were rejected");
  }
  if (numericSafety.missing_sections !== false || numericSafety.scalar_sections !== false) {
    throw new Error("Malformed top-level schema sections were not rejected safely");
  }
  for (const key of ["max_fields_string","max_fields_fraction","max_fields_negative","max_fields_overflow","unknown_type","malformed_properties","malformed_required","malformed_item_limit","malformed_additional_properties","malformed_section_props_schema","missing_section_type","empty_section_type","duplicate_section_type","enum_overflow","enum_too_deep","enum_too_many_nodes"]) {
    if (numericSafety[key] !== false) throw new Error("Malformed schema contract was accepted: " + key);
  }
  checks += 38;

  await expectRejected("immutable schema update", () =>
    database.exec("UPDATE public.site_template_schema_registry SET validation_schema = '{}'::jsonb WHERE template_id = 'tpl_biostudio_v1'")
  );
  await expectRejected("immutable schema delete", () =>
    database.exec("DELETE FROM public.site_template_schema_registry WHERE template_id = 'tpl_biostudio_v1'")
  );

  await expectRejected("publishing without a valid schema-backed starter", async () => {
    await database.query(
      "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ('invalid_template', '1.0.0', 1, 'published', '{}'::jsonb)"
    );
  });

  process.stdout.write(
    "PostgreSQL template schema contract v1: " + checks +
    " rejection/acceptance checks passed in PGlite for both templates; direct RPC validation and immutable schema checks passed.\n"
  );
} finally {
  await database.close();
}
