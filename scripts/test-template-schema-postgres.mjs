import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const initialProfilesSitesMigration = readFileSync(resolve(root, "supabase/migrations/20261218203646_initial_profiles_sites.sql"), "utf8");
const authProfileLifecycleMigration = readFileSync(resolve(root, "supabase/migrations/20261218211058_auth_profile_lifecycle.sql"), "utf8");
const versionedSiteDraftsMigration = readFileSync(resolve(root, "supabase/migrations/20261219070000_versioned_site_drafts.sql"), "utf8");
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
const boundedJsonTraversalMigration = readFileSync(resolve(root, "supabase/migrations/20261220180000_bounded_json_traversal.sql"), "utf8");
const expectedTemplateCreationMigration = readFileSync(resolve(root, "supabase/migrations/20261220190000_expected_template_version_on_site_creation.sql"), "utf8");
const publishLaunchTemplatesMigration = readFileSync(resolve(root, "supabase/migrations/20261220210000_publish_initial_customer_templates.sql"), "utf8");
const enforceSiteAssetReferencesMigration = readFileSync(resolve(root, "supabase/migrations/20261220220000_enforce_site_asset_draft_references.sql"), "utf8");
const transactionalAssetDeletionMigration = readFileSync(resolve(root, "supabase/migrations/20261220230000_transactional_site_asset_deletion.sql"), "utf8");

let PGlite;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
} catch (cause) {
  throw new Error(
    "PGlite is missing. Run npm ci to install the locked development dependencies.",
    { cause }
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

function stableJson(value) {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key) =>
      JSON.stringify(key) + ":" + stableJson(value[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value);
}

function describeJsonDifferences(expected, actual, path = "$", differences = []) {
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) {
      differences.push(path + ".length: expected " + expected.length + ", got " + actual.length);
    }
    for (let index = 0; index < Math.min(expected.length, actual.length); index += 1) {
      describeJsonDifferences(expected[index], actual[index], path + "[" + index + "]", differences);
    }
    return differences;
  }
  if (expected && actual && typeof expected === "object" && typeof actual === "object") {
    for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      if (!Object.hasOwn(expected, key)) differences.push(path + "." + key + ": unexpected key");
      else if (!Object.hasOwn(actual, key)) differences.push(path + "." + key + ": missing key");
      else describeJsonDifferences(expected[key], actual[key], path + "." + key, differences);
    }
    return differences;
  }
  if (expected !== actual) {
    differences.push(path + ": expected " + JSON.stringify(expected) + ", got " + JSON.stringify(actual));
  }
  return differences;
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

function findAssetIdPath(value, path = []) {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findAssetIdPath(value[index], [...path, index]);
      if (found) return found;
    }
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      const next = [...path, key];
      if (/assetId$/i.test(key) && typeof child === "string") return next;
      const found = findAssetIdPath(child, next);
      if (found) return found;
    }
  }
  return null;
}

async function insertSite(id, template, document) {
  await database.query(
    "INSERT INTO public.sites (id, user_id, name, slug, template_id, template_version, content_schema_version, draft_content, revision) VALUES ($1::uuid, $2::uuid, 'Test site', $7, $3, $4, $5, $6::jsonb, 0)",
    [id, userId, template.id, template.version, template.schemaVersion, JSON.stringify(document), 'site-' + id.replaceAll('-', '')]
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

async function serviceRoleQuery(sql, params = []) {
  await database.exec("SET ROLE service_role");
  try {
    return await database.query(sql, params);
  } finally {
    await database.exec("RESET ROLE");
  }
}

async function createDirect(name, slug, templateId, templateVersion, schemaVersion) {
  const template = packages.find((candidate) => candidate.id === templateId);
  return authenticatedQuery(
    "SELECT * FROM public.create_site_draft($1, $2, $3, $4, $5)",
    [
      name,
      slug,
      templateId,
      templateVersion ?? template?.version ?? "1.0.0",
      schemaVersion ?? template?.schemaVersion ?? 1,
    ]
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
    CREATE ROLE supabase_auth_admin;
    CREATE SCHEMA auth;
    CREATE SCHEMA storage;
    CREATE TABLE storage.objects (
      bucket_id text NOT NULL,
      name text NOT NULL,
      owner_id text,
      PRIMARY KEY (bucket_id, name)
    );
    GRANT USAGE ON SCHEMA storage TO authenticated, service_role;
    GRANT SELECT, DELETE ON storage.objects TO authenticated, service_role;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $auth_uid$
        SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
      $auth_uid$;
    GRANT USAGE ON SCHEMA auth TO authenticated, supabase_auth_admin;
  `);

  // Exercise the relevant site/template persistence migration subset against
  // PostgreSQL rather than reconstructing an approximation of the sites table.
  // The site-media migration has a separate isolated PGlite regression harness,
  // which is run alongside this one by npm run test:postgres.
  await database.exec(initialProfilesSitesMigration);
  await database.exec(authProfileLifecycleMigration);
  await database.exec(versionedSiteDraftsMigration);

  await database.exec(secureDraftWritesMigration);
  await database.exec(secureSiteCreationMigration);
  await database.exec(templateRegistryMigration);
  await database.exec(boundDraftWritesMigration);
  await database.exec(siteSlugMigration);
  await database.exec(restrictSiteDeletesMigration);
  await database.exec(urlMigration);
  await database.exec(validationMigration);
  await database.exec(boundedJsonTraversalMigration);
  await database.exec(expectedTemplateCreationMigration);
  await database.exec(publishLaunchTemplatesMigration);
  // The persistence harness uses a minimal media table; the dedicated media
  // harness separately executes and verifies the complete Storage/RLS migration.
  await database.exec(`CREATE TABLE public.site_assets (
    id uuid PRIMARY KEY, site_id uuid NOT NULL, owner_id uuid NOT NULL,
    bucket_id text NOT NULL DEFAULT 'site-media', object_path text, deletion_token uuid
  );`);
  await database.exec(enforceSiteAssetReferencesMigration);
  await database.exec(transactionalAssetDeletionMigration);

  const foreignUserId = "99999999-9999-4999-8999-999999999999";
  await database.query(
    "INSERT INTO auth.users (id) VALUES ($1::uuid), ($2::uuid)",
    [userId, foreignUserId]
  );
  const profileLifecycle = await database.query(
    "SELECT pg_catalog.count(*)::integer AS count FROM public.profiles WHERE id IN ($1::uuid, $2::uuid)",
    [userId, foreignUserId]
  );
  if (profileLifecycle.rows[0]?.count !== 2) {
    throw new Error("The real auth-user lifecycle migration did not create profiles");
  }
  checks += 1;

  for (const template of packages) {
    const validationSchema = {
      sections: template.schema.sections.map(({ type, required, singleton, propsSchema }) => ({ type, required, singleton, propsSchema })),
      registration: { maxFields: template.schema.registration?.maxFields ?? 8 },
    };
    const seededSchema = await database.query(
      "SELECT validation_schema FROM public.site_template_schema_registry WHERE template_id = $1 AND template_version = $2 AND content_schema_version = $3",
      [template.id, template.version, template.schemaVersion]
    );
    if (seededSchema.rows.length !== 1 ||
        stableJson(seededSchema.rows[0].validation_schema) !== stableJson(validationSchema)) {
      const differences = seededSchema.rows.length === 1
        ? describeJsonDifferences(validationSchema, seededSchema.rows[0].validation_schema)
        : ["expected exactly one registry row, got " + seededSchema.rows.length];
      throw new Error(
        "Publication migration did not seed the exact immutable schema for " + template.id +
        ": " + differences.slice(0, 30).join("; ")
      );
    }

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

    const seededTemplate = await database.query(
      "SELECT publication_status, default_document FROM public.site_template_registry WHERE template_id = $1 AND template_version = $2 AND content_schema_version = $3",
      [template.id, template.version, template.schemaVersion]
    );
    if (seededTemplate.rows.length !== 1 ||
        seededTemplate.rows[0].publication_status !== "published" ||
        stableJson(seededTemplate.rows[0].default_document) !== stableJson(template.document)) {
      throw new Error("Publication migration did not seed the exact approved starter for " + template.id);
    }

    const siteId = template.id === "tpl_biostudio_v1"
      ? "22222222-2222-4222-8222-222222222221"
      : "22222222-2222-4222-8222-222222222222";
    await insertSite(siteId, template, template.document);
    const saved = await saveDirect(siteId, template.document);
    if (saved.rows.length !== 1 || Number(saved.rows[0].revision) !== 1) {
      throw new Error("Valid starter document was not accepted for " + template.id);
    }
    checks += 1;

    if (template.id === "tpl_biostudio_v1") {
      const assetSiteId = "88888888-8888-4888-8888-888888888881";
      const otherOwnedSiteId = "88888888-8888-4888-8888-888888888882";
      const sameSiteAssetId = "99999999-9999-4999-8999-999999999991";
      const crossSiteAssetId = "99999999-9999-4999-8999-999999999992";
      const wrongOwnerAssetId = "99999999-9999-4999-8999-999999999993";
      const assetPath = findAssetIdPath(template.document);
      if (!assetPath) throw new Error("BioStudio fixture must contain an assetId field");
      await insertSite(assetSiteId, template, template.document);
      await insertSite(otherOwnedSiteId, template, template.document);
      await database.query(
        "INSERT INTO public.site_assets (id, site_id, owner_id) VALUES ($1::uuid, $2::uuid, $3::uuid), ($4::uuid, $5::uuid, $6::uuid), ($7::uuid, $8::uuid, $9::uuid)",
        [sameSiteAssetId, assetSiteId, userId, crossSiteAssetId, otherOwnedSiteId, userId, wrongOwnerAssetId, assetSiteId, foreignUserId]
      );
      const sameSiteDocument = clone(template.document);
      setPath(sameSiteDocument, assetPath, sameSiteAssetId);
      const helperReferences = await database.query(
        "SELECT asset_id FROM public.jsonb_referenced_asset_ids($1::jsonb)",
        [JSON.stringify(sameSiteDocument)]
      );
      if (!helperReferences.rows.some((row) => row.asset_id === sameSiteAssetId)) {
        throw new Error(
          "Asset reference walker did not extract nested assetId " + assetPath.join(".") +
          ": " + JSON.stringify(helperReferences.rows)
        );
      }
      const sameSiteSave = await saveDirect(assetSiteId, sameSiteDocument);
      if (sameSiteSave.rows.length !== 1 || Number(sameSiteSave.rows[0].revision) !== 1) {
        throw new Error("Direct draft RPC rejected a valid asset belonging to the same site");
      }
      checks += 1;

      // UUID text is case-insensitive; direct RPC behavior must match the
      // application validator and PostgreSQL's native uuid comparison.
      const uppercaseAssetDocument = clone(template.document);
      setPath(uppercaseAssetDocument, assetPath, sameSiteAssetId.toUpperCase());
      const uppercaseAssetSave = await saveDirect(assetSiteId, uppercaseAssetDocument, 1);
      if (uppercaseAssetSave.rows.length !== 1 || Number(uppercaseAssetSave.rows[0].revision) !== 2) {
        throw new Error("Direct draft RPC rejected a valid uppercase UUID asset reference");
      }
      checks += 1;

      const crossSiteDocument = clone(template.document);
      setPath(crossSiteDocument, assetPath, crossSiteAssetId);
      await expectRejected("direct draft RPC cross-site asset reference", () =>
        saveDirect(assetSiteId, crossSiteDocument, 2));
      if (await revisionOf(assetSiteId) !== 2) throw new Error("Rejected cross-site asset reference changed the saved revision");

      const wrongOwnerDocument = clone(template.document);
      setPath(wrongOwnerDocument, assetPath, wrongOwnerAssetId);
      await expectRejected("direct draft RPC wrong-owner asset reference", () =>
        saveDirect(assetSiteId, wrongOwnerDocument, 2));
      if (await revisionOf(assetSiteId) !== 2) throw new Error("Rejected wrong-owner asset reference changed the saved revision");

      const malformedAssetDocument = clone(template.document);
      setPath(malformedAssetDocument, assetPath, "not-a-uuid");
      await expectRejected("direct draft RPC malformed asset UUID", () =>
        saveDirect(assetSiteId, malformedAssetDocument, 2));
      if (await revisionOf(assetSiteId) !== 2) throw new Error("Rejected malformed asset UUID changed the saved revision");
      
      // Save-first ordering: the saved draft acquires the site-row lock and
      // records the reference; deletion preparation must then reject it.
      await expectRejected("delete after a saved draft references the asset", () =>
        authenticatedQuery(
          "SELECT * FROM public.prepare_site_asset_deletion($1::uuid, $2::uuid)",
          [assetSiteId, sameSiteAssetId]
        )
      );

      // Delete-first ordering: preparation acquires the same site-row lock
      // and marks the asset. A subsequent draft save must reject that asset.
      const deletionRaceAssetId = "99999999-9999-4999-8999-999999999994";
      await database.query(
        "INSERT INTO public.site_assets (id, site_id, owner_id, object_path) VALUES ($1::uuid, $2::uuid, $3::uuid, $4)",
        [deletionRaceAssetId, assetSiteId, userId, assetSiteId + "/" + deletionRaceAssetId + "/race.webp"]
      );
      const deletionPreparation = await authenticatedQuery(
        "SELECT * FROM public.prepare_site_asset_deletion($1::uuid, $2::uuid)",
        [assetSiteId, deletionRaceAssetId]
      );
      if (deletionPreparation.rows.length !== 1 || !deletionPreparation.rows[0].deletion_token) {
        throw new Error("Unreferenced asset deletion was not prepared");
      }
      const deletionRaceDocument = clone(template.document);
      setPath(deletionRaceDocument, assetPath, deletionRaceAssetId);
      await expectRejected("save after deletion preparation", () =>
        saveDirect(assetSiteId, deletionRaceDocument, 2)
      );
      if (await revisionOf(assetSiteId) !== 2) {
        throw new Error("A save racing a prepared deletion changed the saved revision");
      }
      checks += 1;

    }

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
      "INSERT INTO public.sites (id, user_id, name, slug, template_id, template_version, content_schema_version, draft_content, revision) VALUES ($1::uuid, $2::uuid, 'Foreign site', $7, $3, $4, $5, $6::jsonb, 0)",
      [foreignSiteId, foreignUserId, template.id, template.version, template.schemaVersion, JSON.stringify(template.document), "site-" + foreignSiteId.replaceAll("-", "")]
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
  // Count every JSON value, including the enum array and its array-valued item:
  // nine schema/envelope nodes precede the enum's null entries.
  const tooManyEnumNodes = Array(49_992).fill(null);
  const enumNodeLimit = Array(49_991).fill(null);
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

  const invalidTraversalLimits = await database.query(`
    SELECT
      public.jsonb_within_template_limits('null'::jsonb, 65, 50000) AS excessive_depth_parameter,
      public.jsonb_within_template_limits('null'::jsonb, 64, 50001) AS excessive_node_parameter,
      public.jsonb_within_template_limits('null'::jsonb, -1, 1) AS negative_depth_parameter,
      public.jsonb_within_template_limits(NULL::jsonb, 64, 1) AS sql_null_value
  `);
  if (Object.values(invalidTraversalLimits.rows[0]).some((value) => value !== false)) {
    throw new Error("JSON traversal helper accepted invalid bounds or SQL NULL");
  }
  checks += 4;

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
    throw new Error("Schema enum JSON values at the documented depth/node limits were rejected: " + JSON.stringify({ depth: numericSafety.enum_depth_at_limit, nodes: numericSafety.enum_nodes_at_limit }));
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

  await expectRejected("service role schema update privilege", () =>
    serviceRoleQuery("UPDATE public.site_template_schema_registry SET validation_schema = '{}'::jsonb WHERE template_id = 'tpl_biostudio_v1'")
  );
  await expectRejected("service role schema delete privilege", () =>
    serviceRoleQuery("DELETE FROM public.site_template_schema_registry WHERE template_id = 'tpl_biostudio_v1'")
  );
  await expectRejected("service role schema truncate privilege", () =>
    serviceRoleQuery("TRUNCATE public.site_template_schema_registry")
  );
  await expectRejected("service role site truncate privilege", () =>
    serviceRoleQuery("TRUNCATE public.sites")
  );
  await expectRejected("service role profile truncate privilege", () =>
    serviceRoleQuery("TRUNCATE public.profiles")
  );
  await expectRejected("service role template registry truncate privilege", () =>
    serviceRoleQuery("TRUNCATE public.site_template_registry")
  );

  const oversizedValidationSchema = JSON.stringify({
    registration: { maxFields: 8 },
    sections: [],
    annotation: "x".repeat(1_000_001),
  });
  await expectRejected("validation schema byte limit", () =>
    serviceRoleQuery(
      "INSERT INTO public.site_template_schema_registry (template_id, template_version, content_schema_version, validation_schema) VALUES ('oversized_schema_probe', '1.0.0', 1, $1::jsonb)",
      [oversizedValidationSchema]
    )
  );
  const oversizedStarterDocument = JSON.stringify({ metadata: "x".repeat(1_000_001) });
  await expectRejected("template starter document byte limit", () =>
    serviceRoleQuery(
      "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ('oversized_starter_probe', '1.0.0', 1, 'unpublished', $1::jsonb)",
      [oversizedStarterDocument]
    )
  );
  await expectRejected("published starter document byte guard before schema validation", () =>
    serviceRoleQuery(
      "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ('oversized_published_starter_probe', '1.0.0', 1, 'published', $1::jsonb)",
      [oversizedStarterDocument]
    )
  );

  await expectRejected("publishing without a valid schema-backed starter", async () => {
    await database.query(
      "INSERT INTO public.site_template_registry (template_id, template_version, content_schema_version, publication_status, default_document) VALUES ('invalid_template', '1.0.0', 1, 'published', '{}'::jsonb)"
    );
  });


  await expectRejected("service role registering a malformed immutable schema", () =>
    serviceRoleQuery(
      "INSERT INTO public.site_template_schema_registry (template_id, template_version, content_schema_version, validation_schema) VALUES ('invalid_schema_probe', '1.0.0', 1, $1::jsonb)",
      [JSON.stringify({ registration: { maxFields: 8 }, sections: [{ type: "probe", propsSchema: { type: "unsupported" } }] })]
    )
  );
  const malformedSchemaCount = await database.query(
    "SELECT pg_catalog.count(*)::integer AS count FROM public.site_template_schema_registry WHERE template_id = 'invalid_schema_probe'"
  );
  if (malformedSchemaCount.rows[0]?.count !== 0) {
    throw new Error("Malformed immutable schema was stored despite the insert validation trigger");
  }
  checks += 1;

  const access = await database.query(`
    SELECT
      pg_catalog.has_table_privilege('anon', 'public.sites', 'SELECT') AS anon_site_select,
      pg_catalog.has_table_privilege('authenticated', 'public.profiles', 'SELECT') AS profile_select,
      pg_catalog.has_table_privilege('anon', 'public.profiles', 'SELECT') AS anon_profile_select,
      pg_catalog.has_table_privilege('anon', 'public.site_template_registry', 'SELECT') AS anon_template_registry_select,
      pg_catalog.has_table_privilege('anon', 'public.site_template_schema_registry', 'SELECT') AS anon_schema_registry_select,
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
      pg_catalog.has_table_privilege('service_role', 'public.sites', 'SELECT') AS service_sites_select,
      pg_catalog.has_table_privilege('service_role', 'public.sites', 'INSERT') AS service_sites_insert,
      pg_catalog.has_table_privilege('service_role', 'public.sites', 'UPDATE') AS service_sites_update,
      pg_catalog.has_table_privilege('service_role', 'public.sites', 'DELETE') AS service_sites_delete,
      pg_catalog.has_table_privilege('service_role', 'public.sites', 'TRUNCATE') AS service_sites_truncate,
      pg_catalog.has_table_privilege('service_role', 'public.sites', 'TRIGGER') AS service_sites_trigger,
      pg_catalog.has_table_privilege('service_role', 'public.sites', 'REFERENCES') AS service_sites_references,
      pg_catalog.has_table_privilege('service_role', 'public.sites', 'MAINTAIN') AS service_sites_maintain,
      pg_catalog.has_table_privilege('service_role', 'public.profiles', 'SELECT') AS service_profiles_select,
      pg_catalog.has_table_privilege('service_role', 'public.profiles', 'INSERT') AS service_profiles_insert,
      pg_catalog.has_table_privilege('service_role', 'public.profiles', 'UPDATE') AS service_profiles_update,
      pg_catalog.has_table_privilege('service_role', 'public.profiles', 'DELETE') AS service_profiles_delete,
      pg_catalog.has_table_privilege('service_role', 'public.profiles', 'TRUNCATE') AS service_profiles_truncate,
      pg_catalog.has_table_privilege('service_role', 'public.profiles', 'TRIGGER') AS service_profiles_trigger,
      pg_catalog.has_table_privilege('service_role', 'public.profiles', 'REFERENCES') AS service_profiles_references,
      pg_catalog.has_table_privilege('service_role', 'public.profiles', 'MAINTAIN') AS service_profiles_maintain,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'SELECT') AS service_template_select,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'INSERT') AS service_template_insert,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'UPDATE') AS service_template_update,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'DELETE') AS service_template_delete,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'TRUNCATE') AS service_template_truncate,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'TRIGGER') AS service_template_trigger,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'REFERENCES') AS service_template_references,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_registry', 'MAINTAIN') AS service_template_maintain,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_schema_registry', 'SELECT') AS service_schema_select,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_schema_registry', 'INSERT') AS service_schema_insert,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_schema_registry', 'UPDATE') AS service_schema_update,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_schema_registry', 'DELETE') AS service_schema_delete,
      pg_catalog.has_table_privilege('service_role', 'public.site_template_schema_registry', 'TRUNCATE') AS service_schema_truncate,
      (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.site_template_registry'::regclass) AS template_registry_rls,
      (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.site_template_schema_registry'::regclass) AS schema_registry_rls,
      (SELECT rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = 'service_role') AS service_role_bypass_rls,
      pg_catalog.has_function_privilege('anon', 'public.utf16_code_units(text)', 'EXECUTE') AS anon_utf16_helper,
      pg_catalog.has_function_privilege('anon', 'public.jsonb_number_is_js_finite(jsonb)', 'EXECUTE') AS anon_finite_scalar_helper,
      pg_catalog.has_function_privilege('anon', 'public.jsonb_numbers_are_js_finite(jsonb)', 'EXECUTE') AS anon_finite_tree_helper,
      pg_catalog.has_function_privilege('anon', 'public.jsonb_number_is_nonnegative_int32(jsonb)', 'EXECUTE') AS anon_integer_helper,
      pg_catalog.has_function_privilege('anon', 'public.jsonb_within_template_limits(jsonb,integer,integer)', 'EXECUTE') AS anon_limits_helper,
      pg_catalog.has_function_privilege('anon', 'public.jsonb_matches_template_schema(jsonb,jsonb)', 'EXECUTE') AS anon_match_helper,
      pg_catalog.has_function_privilege('anon', 'public.jsonb_template_schema_contract_is_valid(jsonb)', 'EXECUTE') AS anon_contract_helper,
      pg_catalog.has_function_privilege('anon', 'public.validate_template_document(jsonb,jsonb)', 'EXECUTE') AS anon_document_helper,
      pg_catalog.has_function_privilege('anon', 'public.reject_template_schema_mutation()', 'EXECUTE') AS anon_schema_trigger,
      pg_catalog.has_function_privilege('authenticated', 'public.reject_template_schema_mutation()', 'EXECUTE') AS authenticated_schema_trigger,
      pg_catalog.has_function_privilege('anon', 'public.require_published_template_schema()', 'EXECUTE') AS anon_publication_trigger,
      pg_catalog.has_function_privilege('authenticated', 'public.require_published_template_schema()', 'EXECUTE') AS authenticated_publication_trigger,
      pg_catalog.has_function_privilege('anon', 'public.validate_template_schema_registry_insert()', 'EXECUTE') AS anon_schema_insert_trigger,
      pg_catalog.has_function_privilege('authenticated', 'public.validate_template_schema_registry_insert()', 'EXECUTE') AS authenticated_schema_insert_trigger,
      pg_catalog.has_function_privilege('service_role', 'public.validate_template_schema_registry_insert()', 'EXECUTE') AS service_schema_insert_trigger,
      pg_catalog.has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE') AS anon_auth_trigger,
      pg_catalog.has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE') AS authenticated_auth_trigger,
      pg_catalog.has_function_privilege('supabase_auth_admin', 'public.handle_new_user()', 'EXECUTE') AS auth_admin_auth_trigger,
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
      pg_catalog.has_function_privilege('anon', 'public.jsonb_tree_contract_is_valid(jsonb,integer,integer,boolean)', 'EXECUTE') AS anon_tree_contract_helper,
      pg_catalog.has_function_privilege('authenticated', 'public.jsonb_tree_contract_is_valid(jsonb,integer,integer,boolean)', 'EXECUTE') AS authenticated_tree_contract_helper,
      pg_catalog.has_function_privilege('anon', 'public.save_site_draft(uuid,bigint,jsonb,integer)', 'EXECUTE') AS anon_save,
      pg_catalog.has_function_privilege('authenticated', 'public.save_site_draft(uuid,bigint,jsonb,integer)', 'EXECUTE') AS authenticated_save,
      pg_catalog.has_function_privilege('anon', 'public.create_site_draft(text,text,text,text,integer)', 'EXECUTE') AS anon_create,
      pg_catalog.has_function_privilege('authenticated', 'public.create_site_draft(text,text,text,text,integer)', 'EXECUTE') AS authenticated_create,
      pg_catalog.to_regprocedure('public.create_site_draft(text,text,text,text,integer,jsonb)') IS NULL AS caller_supplied_create_removed,
      pg_catalog.to_regprocedure('public.create_site_draft(text,text,text)') IS NULL AS legacy_create_removed
  `);
  if (!/AND registry\.publication_status = 'published'\s+-- Serialize creation against concurrent publication changes to this row\.\s+FOR SHARE;/m.test(siteSlugMigration)) {
    throw new Error("Site creation does not lock the published template row against concurrent publication changes");
  }
  const grants = access.rows[0];
  if (grants.anon_site_select !== false || grants.profile_select !== true || grants.anon_profile_select !== false || grants.anon_template_registry_select !== false ||
      grants.anon_schema_registry_select !== false ||
      grants.site_select !== true || grants.site_insert !== false || grants.site_update !== false ||
      grants.site_delete !== false || grants.template_registry_select !== false ||
      grants.template_registry_insert !== false || grants.template_registry_update !== false ||
      grants.template_registry_delete !== false || grants.schema_registry_select !== false ||
      grants.schema_registry_insert !== false || grants.schema_registry_update !== false ||
      grants.schema_registry_delete !== false || grants.service_sites_select !== true || grants.service_sites_insert !== true ||
      grants.service_sites_update !== true || grants.service_sites_delete !== true ||
      grants.service_sites_truncate !== false || grants.service_sites_trigger !== false ||
      grants.service_sites_references !== false || grants.service_sites_maintain !== false ||
      grants.service_profiles_select !== true || grants.service_profiles_insert !== true ||
      grants.service_profiles_update !== true || grants.service_profiles_delete !== true ||
      grants.service_profiles_truncate !== false || grants.service_profiles_trigger !== false ||
      grants.service_profiles_references !== false || grants.service_profiles_maintain !== false ||
      grants.service_template_select !== true || grants.service_template_insert !== true ||
      grants.service_template_update !== true || grants.service_template_delete !== true ||
      grants.service_template_truncate !== false || grants.service_template_trigger !== false ||
      grants.service_template_references !== false || grants.service_template_maintain !== false || grants.service_schema_select !== true ||
      grants.service_schema_insert !== true || grants.service_schema_update !== false ||
      grants.service_schema_delete !== false || grants.service_schema_truncate !== false ||
      grants.template_registry_rls !== true || grants.schema_registry_rls !== true ||
      grants.service_role_bypass_rls !== true ||
      grants.anon_utf16_helper !== false || grants.anon_finite_scalar_helper !== false ||
      grants.anon_finite_tree_helper !== false || grants.anon_integer_helper !== false ||
      grants.anon_limits_helper !== false || grants.anon_match_helper !== false ||
      grants.anon_contract_helper !== false || grants.anon_document_helper !== false ||
      grants.anon_schema_trigger !== false || grants.authenticated_schema_trigger !== false ||
      grants.anon_publication_trigger !== false || grants.authenticated_publication_trigger !== false ||
      grants.anon_schema_insert_trigger !== false || grants.authenticated_schema_insert_trigger !== false ||
      grants.service_schema_insert_trigger !== false ||
      grants.anon_auth_trigger !== false || grants.authenticated_auth_trigger !== false ||
      grants.auth_admin_auth_trigger !== true || grants.anon_url_validator !== false ||
      grants.authenticated_url_validator !== false || grants.authenticated_utf16_helper !== false ||
      grants.authenticated_finite_scalar_helper !== false || grants.authenticated_finite_tree_helper !== false ||
      grants.authenticated_integer_helper !== false || grants.authenticated_limits_helper !== false ||
      grants.authenticated_match_helper !== false || grants.authenticated_contract_helper !== false ||
      grants.authenticated_document_helper !== false || grants.anon_tree_contract_helper !== false ||
      grants.authenticated_tree_contract_helper !== false || grants.anon_save !== false ||
      grants.authenticated_save !== true || grants.anon_create !== false ||
      grants.authenticated_create !== true || grants.caller_supplied_create_removed !== true ||
      grants.legacy_create_removed !== true) {
    throw new Error("Final database table/function permissions do not match the customer write boundary: " + JSON.stringify(grants));
  }
  checks += 85;

  for (const [index, template] of packages.entries()) {
    const created = await createDirect(
      "Created through trusted RPC",
      index === 0 ? "created-bio" : "created-skillbridge",
      template.id
    );
    if (created.rows.length !== 1 || created.rows[0].template_version !== template.version ||
        Number(created.rows[0].content_schema_version) !== template.schemaVersion ||
        Number(created.rows[0].revision) !== 0) {
      throw new Error("Trusted site-creation RPC did not use the published registry contract for " + template.id);
    }
    const createdStored = await database.query(
      "SELECT draft_content = $2::jsonb AS starter_matches, user_id = $3::uuid AS owner_matches FROM public.sites WHERE id = $1::uuid",
      [created.rows[0].id, JSON.stringify(template.document), userId]
    );
    if (createdStored.rows[0]?.starter_matches !== true || createdStored.rows[0]?.owner_matches !== true) {
      throw new Error("Trusted site-creation RPC did not preserve the authoritative starter and authenticated owner for " + template.id);
    }
    checks += 2;
  }

  await expectRejected("creating a site with a stale application template version", () =>
    createDirect("Stale package version", "stale-package-version", packages[0].id, "9.9.9", packages[0].schemaVersion)
  );
  await expectRejected("creating a site with a stale document schema version", () =>
    createDirect("Stale schema version", "stale-schema-version", packages[0].id, packages[0].version, packages[0].schemaVersion + 1)
  );
  const rejectedVersionSites = await database.query(
    "SELECT pg_catalog.count(*)::integer AS count FROM public.sites WHERE slug IN ('stale-package-version', 'stale-schema-version')"
  );
  if (rejectedVersionSites.rows[0]?.count !== 0) {
    throw new Error("A mismatched application package created an inaccessible site draft");
  }
  checks += 1;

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

  await expectRejected("creating a site with a blank name", () =>
    createDirect(" ", "blank-name", packages[0].id)
  );
  await expectRejected("creating a site with an 81-character name", () =>
    createDirect("x".repeat(81), "long-name", packages[0].id)
  );
  await expectRejected("creating a site with a malformed slug", () =>
    createDirect("Malformed slug", "Invalid_Slug", packages[0].id)
  );
  await expectRejected("creating a duplicate owner slug", () =>
    createDirect("Duplicate slug", "created-bio", packages[0].id)
  );

  const ownedSiteId = "22222222-2222-4222-8222-222222222221";
  const foreignSiteId = "66666666-6666-4666-8666-666666666661";
  const profileVisibility = await authenticatedQuery(
    "SELECT pg_catalog.count(*)::integer AS visible FROM public.profiles WHERE id = $1::uuid OR id = $2::uuid",
    [userId, foreignUserId]
  );
  if (profileVisibility.rows[0].visible !== 1) {
    throw new Error("Authenticated profile reads escaped owner-scoped row security");
  }
  checks += 1;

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
