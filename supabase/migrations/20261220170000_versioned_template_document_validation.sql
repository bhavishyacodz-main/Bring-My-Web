-- Versioned, immutable template validation contracts enforced by PostgreSQL.
-- The publication registry remains empty until a separate reviewed approval action.
CREATE TABLE public.site_template_schema_registry (
  template_id text NOT NULL,
  template_version text NOT NULL,
  content_schema_version integer NOT NULL,
  validation_schema jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_template_schema_registry_pk
    PRIMARY KEY (template_id, template_version, content_schema_version),
  CONSTRAINT site_template_schema_registry_id_format
    CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  CONSTRAINT site_template_schema_registry_version_length
    CHECK (pg_catalog.char_length(template_version) BETWEEN 1 AND 64),
  CONSTRAINT site_template_schema_registry_schema_version_positive
    CHECK (content_schema_version > 0),
  CONSTRAINT site_template_schema_registry_schema_object
    CHECK (
      pg_catalog.jsonb_typeof(validation_schema) = 'object'
      AND pg_catalog.jsonb_typeof(validation_schema->'sections') = 'array'
      AND pg_catalog.jsonb_typeof(validation_schema->'registration') = 'object'
    )
);

COMMENT ON TABLE public.site_template_schema_registry IS
  'Immutable validation contract keyed by exact template ID, package version and document schema version. Customer roles cannot read or modify it.';

ALTER TABLE public.site_template_schema_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_template_schema_registry FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.site_template_schema_registry TO service_role;

CREATE OR REPLACE FUNCTION public.reject_template_schema_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Template validation schemas are immutable; register a new version'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_template_schema_mutation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER site_template_schema_registry_immutable
  BEFORE UPDATE OR DELETE ON public.site_template_schema_registry
  FOR EACH ROW EXECUTE FUNCTION public.reject_template_schema_mutation();

-- JavaScript string.length counts UTF-16 code units, not Unicode code points.
-- This keeps JSON-schema maxLength/minLength checks identical for astral characters.
CREATE OR REPLACE FUNCTION public.utf16_code_units(p_value text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT COALESCE(
    pg_catalog.sum(
      CASE WHEN pg_catalog.ascii(pg_catalog.substr(p_value, position, 1)) > 65535
        THEN 2 ELSE 1 END
    ),
    0
  )::integer
  FROM pg_catalog.generate_series(1, pg_catalog.char_length(p_value)) AS positions(position);
$$;

-- JavaScript JSON.parse produces IEEE-754 binary64 numbers. PostgreSQL jsonb
-- stores exact numeric values, so reject values that become non-finite in JS.
-- Keep the scalar cast isolated so overflow becomes false rather than an exception.
CREATE OR REPLACE FUNCTION public.jsonb_number_is_js_finite(p_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $jsonb_number_finite$
DECLARE
  v_number double precision;
BEGIN
  IF pg_catalog.jsonb_typeof(p_value) IS DISTINCT FROM 'number' THEN
    RETURN false;
  END IF;
  BEGIN
    v_number := (p_value #>> '{}')::double precision;
  EXCEPTION WHEN numeric_value_out_of_range THEN
    RETURN false;
  END;
  RETURN v_number NOT IN ('Infinity'::double precision, '-Infinity'::double precision, 'NaN'::double precision);
END;
$jsonb_number_finite$;

-- Traverse iteratively through a bounded recursive CTE. The previous PL/pgSQL
-- implementation recursively called itself once per JSON level; deeply nested
-- customer input could exhaust PostgreSQL's call stack before the document-limit
-- predicate returned false. Stop expansion beyond the depth boundary and reject
-- the whole value if either global limit is exceeded.
CREATE OR REPLACE FUNCTION public.jsonb_numbers_are_js_finite(p_value jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $jsonb_numbers_finite$
  WITH RECURSIVE walk(value, depth) AS (
    SELECT p_value, 0
    UNION ALL
    SELECT child.value, walk.depth + 1
    FROM walk
    CROSS JOIN LATERAL (
      SELECT array_item.value
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(walk.value) = 'array'
          THEN walk.value ELSE '[]'::jsonb END
      ) AS array_item(value)
      UNION ALL
      SELECT object_item.value
      FROM pg_catalog.jsonb_each(
        CASE WHEN pg_catalog.jsonb_typeof(walk.value) = 'object'
          THEN walk.value ELSE '{}'::jsonb END
      ) AS object_item(key, value)
    ) AS child
    WHERE walk.depth < 65
  )
  SELECT pg_catalog.count(*) <= 50000
     AND COALESCE(pg_catalog.max(depth), 0) <= 64
     AND COALESCE(pg_catalog.bool_and(
       CASE WHEN pg_catalog.jsonb_typeof(value) = 'number'
         THEN public.jsonb_number_is_js_finite(value)
         ELSE true END
     ), true)
  FROM walk;
$jsonb_numbers_finite$;

CREATE OR REPLACE FUNCTION public.jsonb_within_template_limits(
  p_value jsonb,
  p_max_depth integer DEFAULT 64,
  p_max_nodes integer DEFAULT 50000
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  WITH RECURSIVE walk(value, depth) AS (
    SELECT p_value, 0
    UNION ALL
    SELECT child.value, walk.depth + 1
    FROM walk
    CROSS JOIN LATERAL (
      SELECT array_item.value
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(walk.value) = 'array'
          THEN walk.value ELSE '[]'::jsonb END
      ) AS array_item(value)
      UNION ALL
      SELECT object_item.value
      FROM pg_catalog.jsonb_each(
        CASE WHEN pg_catalog.jsonb_typeof(walk.value) = 'object'
          THEN walk.value ELSE '{}'::jsonb END
      ) AS object_item(key, value)
    ) AS child
  )
  SELECT pg_catalog.count(*) <= p_max_nodes
     AND COALESCE(pg_catalog.max(depth), 0) <= p_max_depth
  FROM walk;
$$;

CREATE OR REPLACE FUNCTION public.jsonb_number_is_nonnegative_int32(p_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $jsonb_int32$
DECLARE
  v_number double precision;
BEGIN
  IF pg_catalog.jsonb_typeof(p_value) <> 'number' THEN RETURN false; END IF;
  IF NOT public.jsonb_numbers_are_js_finite(p_value) THEN RETURN false; END IF;
  v_number := (p_value #>> '{}')::double precision;
  RETURN v_number BETWEEN 0 AND 2147483647
    AND pg_catalog.trunc(v_number) = v_number;
EXCEPTION WHEN numeric_value_out_of_range THEN
  RETURN false;
END;
$jsonb_int32$;

REVOKE ALL ON FUNCTION public.jsonb_number_is_nonnegative_int32(jsonb)
  FROM PUBLIC, anon, authenticated;

-- Validate consumed schema keywords throughout the complete schema, including
-- optional properties absent from the starter document. Malformed schemas fail closed.
CREATE OR REPLACE FUNCTION public.jsonb_template_schema_contract_is_valid(p_schema jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  -- Traverse only schema-bearing keywords. "default" and "enum" contain
  -- instance data, not nested schemas, and must not be interpreted as bounds.
  WITH RECURSIVE schema_nodes(value) AS (
    -- Section descriptors are package metadata, not JSON Schema nodes:
    -- their "type" is a section identifier and "required" is a boolean.
    -- Begin at each propsSchema so those descriptor fields are never
    -- misinterpreted as JSON Schema keywords.
    SELECT section.value->'propsSchema'
    FROM pg_catalog.jsonb_array_elements(
      CASE WHEN pg_catalog.jsonb_typeof(p_schema->'sections') = 'array'
        THEN p_schema->'sections' ELSE '[]'::jsonb END
    ) AS section(value)
    -- Do not begin recursive traversal for an oversized or over-deep schema.
    WHERE public.jsonb_within_template_limits(p_schema, 64, 50000)
    UNION ALL
    SELECT child.value
    FROM schema_nodes AS node
    CROSS JOIN LATERAL (
      SELECT property.value
      FROM pg_catalog.jsonb_each(
        CASE WHEN pg_catalog.jsonb_typeof(node.value->'properties') = 'object'
          THEN node.value->'properties' ELSE '{}'::jsonb END
      ) AS property(key, value)
      UNION ALL
      SELECT node.value->'items'
      WHERE node.value ? 'items'
    ) AS child
  )
  SELECT
    public.jsonb_within_template_limits(p_schema, 64, 50000)
    AND public.jsonb_numbers_are_js_finite(p_schema)
    AND COALESCE(pg_catalog.jsonb_typeof(p_schema->'sections') = 'array', false)
    AND COALESCE(pg_catalog.jsonb_typeof(p_schema->'registration') = 'object', false)
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(p_schema->'sections') = 'array'
          THEN p_schema->'sections' ELSE '[]'::jsonb END
      ) AS section(value)
      WHERE pg_catalog.jsonb_typeof(section.value) <> 'object'
        OR pg_catalog.jsonb_typeof(section.value->'type') IS DISTINCT FROM 'string'
        OR section.value->>'type' = ''
        OR pg_catalog.jsonb_typeof(section.value->'propsSchema') IS DISTINCT FROM 'object'
        OR (section.value ? 'required' AND pg_catalog.jsonb_typeof(section.value->'required') IS DISTINCT FROM 'boolean')
        OR (section.value ? 'singleton' AND pg_catalog.jsonb_typeof(section.value->'singleton') IS DISTINCT FROM 'boolean')
    )
    AND NOT EXISTS (
      SELECT section.value->>'type'
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(p_schema->'sections') = 'array'
          THEN p_schema->'sections' ELSE '[]'::jsonb END
      ) AS section(value)
      GROUP BY section.value->>'type'
      HAVING pg_catalog.count(*) > 1
    )
    AND NOT EXISTS (
      SELECT 1 FROM schema_nodes
      WHERE pg_catalog.jsonb_typeof(value) IS DISTINCT FROM 'object'
    )
    AND (
      NOT ((p_schema->'registration') ? 'maxFields')
      OR public.jsonb_number_is_nonnegative_int32(p_schema #> '{registration,maxFields}')
    )
    AND NOT EXISTS (
      SELECT 1 FROM schema_nodes
      WHERE pg_catalog.jsonb_typeof(value) = 'object'
        AND (
          (value ? 'minimum' AND (pg_catalog.jsonb_typeof(value->'minimum') IS DISTINCT FROM 'number'
            OR NOT public.jsonb_numbers_are_js_finite(value->'minimum')))
          OR (value ? 'maximum' AND (pg_catalog.jsonb_typeof(value->'maximum') IS DISTINCT FROM 'number'
            OR NOT public.jsonb_numbers_are_js_finite(value->'maximum')))
          OR EXISTS (
            SELECT 1 FROM pg_catalog.jsonb_each(value) AS keyword(key, setting)
            WHERE keyword.key IN ('minLength', 'maxLength', 'minItems', 'maxItems')
              AND NOT public.jsonb_number_is_nonnegative_int32(keyword.setting)
          )
          OR (value ? 'type' AND (pg_catalog.jsonb_typeof(value->'type') <> 'string'
            OR value->>'type' NOT IN ('object','array','string','number','integer','boolean','null')))
          OR (value ? 'properties' AND pg_catalog.jsonb_typeof(value->'properties') <> 'object')
          OR (value ? 'items' AND pg_catalog.jsonb_typeof(value->'items') <> 'object')
          OR (value ? 'required' AND (
            pg_catalog.jsonb_typeof(value->'required') <> 'array'
            OR EXISTS (
              SELECT 1 FROM pg_catalog.jsonb_array_elements(
                CASE WHEN pg_catalog.jsonb_typeof(value->'required') = 'array' THEN value->'required' ELSE '[]'::jsonb END
              ) AS required_item(item)
              WHERE pg_catalog.jsonb_typeof(required_item.item) <> 'string'
            )))
          OR (value ? 'enum' AND (
            pg_catalog.jsonb_typeof(value->'enum') <> 'array'
            OR NOT public.jsonb_numbers_are_js_finite(value->'enum')
            OR EXISTS (
              SELECT 1 FROM pg_catalog.jsonb_array_elements(
                CASE WHEN pg_catalog.jsonb_typeof(value->'enum') = 'array' THEN value->'enum' ELSE '[]'::jsonb END
              ) AS enum_item(item)
              WHERE NOT public.jsonb_within_template_limits(enum_item.item, 64, 50000)
            )
          ))
          OR (value ? 'additionalProperties' AND pg_catalog.jsonb_typeof(value->'additionalProperties') <> 'boolean')
        )
    );
$$;

REVOKE ALL ON FUNCTION public.jsonb_template_schema_contract_is_valid(jsonb)
  FROM PUBLIC, anon, authenticated;

-- Implements exactly the JSON-schema subset currently consumed by
-- validate-template-document.ts: type, properties, required,
-- additionalProperties, items, enum, min/maxLength, min/maxItems,
-- and minimum/maximum. "default" is intentionally not an assertion.
CREATE OR REPLACE FUNCTION public.jsonb_matches_template_schema(
  p_value jsonb,
  p_schema jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  v_type text;
  v_key text;
  v_child jsonb;
  v_child_schema jsonb;
  v_length integer;
  v_number double precision;
BEGIN
  IF p_value IS NULL OR p_schema IS NULL
     OR pg_catalog.jsonb_typeof(p_schema) <> 'object' THEN
    RETURN false;
  END IF;

  -- Validate numeric schema keywords independently of the instance type.
  -- A malformed schema is invalid even when the current value is not numeric.
  IF p_schema ? 'minimum' THEN
    IF pg_catalog.jsonb_typeof(p_schema->'minimum') <> 'number'
       OR NOT public.jsonb_numbers_are_js_finite(p_schema->'minimum') THEN
      RETURN false;
    END IF;
  END IF;
  IF p_schema ? 'maximum' THEN
    IF pg_catalog.jsonb_typeof(p_schema->'maximum') <> 'number'
       OR NOT public.jsonb_numbers_are_js_finite(p_schema->'maximum') THEN
      RETURN false;
    END IF;
  END IF;

  v_type := p_schema->>'type';
  IF v_type IS NOT NULL THEN
    CASE v_type
      WHEN 'object' THEN
        IF pg_catalog.jsonb_typeof(p_value) <> 'object' THEN RETURN false; END IF;
      WHEN 'array' THEN
        IF pg_catalog.jsonb_typeof(p_value) <> 'array' THEN RETURN false; END IF;
      WHEN 'string' THEN
        IF pg_catalog.jsonb_typeof(p_value) <> 'string' THEN RETURN false; END IF;
      WHEN 'number' THEN
        IF pg_catalog.jsonb_typeof(p_value) <> 'number' THEN RETURN false; END IF;
      WHEN 'integer' THEN
        -- Keep the finite check in a separate procedural step: SQL boolean
        -- expressions may be reordered, so an OR guard cannot protect a cast.
        IF pg_catalog.jsonb_typeof(p_value) <> 'number' THEN RETURN false; END IF;
        IF NOT public.jsonb_numbers_are_js_finite(p_value) THEN RETURN false; END IF;
        v_number := (p_value #>> '{}')::double precision;
        IF pg_catalog.trunc(v_number) <> v_number THEN RETURN false; END IF;
      WHEN 'boolean' THEN
        IF pg_catalog.jsonb_typeof(p_value) <> 'boolean' THEN RETURN false; END IF;
      WHEN 'null' THEN
        IF pg_catalog.jsonb_typeof(p_value) <> 'null' THEN RETURN false; END IF;
      ELSE
        -- Match the TypeScript validator: an unknown/missing schema type
        -- does not itself reject a value.
        NULL;
    END CASE;
  END IF;

  IF pg_catalog.jsonb_typeof(p_value) = 'number'
     AND NOT public.jsonb_numbers_are_js_finite(p_value) THEN
    RETURN false;
  END IF;

  IF p_schema ? 'enum' AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_schema->'enum') AS allowed(value)
    WHERE pg_catalog.jsonb_typeof(p_value) NOT IN ('object', 'array')
      AND pg_catalog.jsonb_typeof(allowed.value) NOT IN ('object', 'array')
      AND CASE
        WHEN pg_catalog.jsonb_typeof(p_value) = 'number'
          AND pg_catalog.jsonb_typeof(allowed.value) = 'number'
        THEN (allowed.value #>> '{}')::double precision = (p_value #>> '{}')::double precision
        ELSE allowed.value = p_value
      END
  ) THEN
    RETURN false;
  END IF;

  IF pg_catalog.jsonb_typeof(p_value) = 'string' THEN
    v_length := public.utf16_code_units(p_value #>> '{}');
    IF p_schema ? 'minLength' AND v_length < (p_schema->>'minLength')::integer THEN RETURN false; END IF;
    IF p_schema ? 'maxLength' AND v_length > (p_schema->>'maxLength')::integer THEN RETURN false; END IF;
  ELSIF pg_catalog.jsonb_typeof(p_value) = 'number' THEN
    v_number := (p_value #>> '{}')::double precision;
    IF p_schema ? 'minimum' AND v_number < (p_schema->>'minimum')::double precision THEN RETURN false; END IF;
    IF p_schema ? 'maximum' AND v_number > (p_schema->>'maximum')::double precision THEN RETURN false; END IF;
  ELSIF pg_catalog.jsonb_typeof(p_value) = 'array' THEN
    v_length := pg_catalog.jsonb_array_length(p_value);
    IF p_schema ? 'minItems' AND v_length < (p_schema->>'minItems')::integer THEN RETURN false; END IF;
    IF p_schema ? 'maxItems' AND v_length > (p_schema->>'maxItems')::integer THEN RETURN false; END IF;
    IF p_schema ? 'items' THEN
      FOR v_child IN SELECT item.value FROM pg_catalog.jsonb_array_elements(p_value) AS item(value)
      LOOP
        IF NOT public.jsonb_matches_template_schema(v_child, p_schema->'items') THEN RETURN false; END IF;
      END LOOP;
    END IF;
  ELSIF pg_catalog.jsonb_typeof(p_value) = 'object' THEN
    IF p_schema ? 'required' THEN
      FOR v_key IN SELECT required_key.value
        FROM pg_catalog.jsonb_array_elements_text(p_schema->'required') AS required_key(value)
      LOOP
        IF NOT (p_value ? v_key) THEN RETURN false; END IF;
      END LOOP;
    END IF;

    FOR v_key, v_child IN SELECT object_item.key, object_item.value
      FROM pg_catalog.jsonb_each(p_value) AS object_item(key, value)
    LOOP
      v_child_schema := p_schema->'properties'->v_key;
      IF v_child_schema IS NOT NULL THEN
        IF NOT public.jsonb_matches_template_schema(v_child, v_child_schema) THEN RETURN false; END IF;
      ELSIF p_schema->'additionalProperties' = 'false'::jsonb THEN
        RETURN false;
      END IF;
    END LOOP;
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_template_document(
  p_document jsonb,
  p_validation_schema jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  v_section jsonb;
  v_section_schema jsonb;
  v_definition jsonb;
  v_type text;
  v_id text;
  v_count integer;
  v_total integer;
  v_distinct integer;
  v_max_fields integer;
  v_bad_url boolean;
BEGIN
  IF p_document IS NULL OR p_validation_schema IS NULL
     OR pg_catalog.jsonb_typeof(p_document) <> 'object'
     OR pg_catalog.jsonb_typeof(p_validation_schema) <> 'object' THEN
    RETURN false;
  END IF;

  IF NOT public.jsonb_numbers_are_js_finite(p_document) THEN RETURN false; END IF;
  IF NOT public.jsonb_template_schema_contract_is_valid(p_validation_schema) THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_object_keys(p_document) AS k(key)
    WHERE k.key NOT IN ('site', 'sections', 'registration', 'metadata')
  ) THEN RETURN false; END IF;

  IF pg_catalog.jsonb_typeof(p_document->'site') IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(p_document #> '{site,title}') IS DISTINCT FROM 'string'
     OR pg_catalog.jsonb_typeof(p_document #> '{site,description}') IS DISTINCT FROM 'string' THEN
    RETURN false;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_object_keys(p_document->'site') AS k(key)
    WHERE k.key NOT IN ('title', 'description')
  ) THEN RETURN false; END IF;
  IF public.utf16_code_units(p_document #>> '{site,title}') > 120
     OR public.utf16_code_units(p_document #>> '{site,description}') > 320 THEN
    RETURN false;
  END IF;

  IF pg_catalog.jsonb_typeof(p_document->'registration') IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(p_document #> '{registration,fields}') IS DISTINCT FROM 'array' THEN
    RETURN false;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_object_keys(p_document->'registration') AS k(key)
    WHERE k.key NOT IN ('fields')
  ) THEN RETURN false; END IF;
  v_max_fields := CASE WHEN p_validation_schema #> '{registration,maxFields}' IS NULL THEN 8 ELSE (p_validation_schema #>> '{registration,maxFields}')::integer END;
  IF pg_catalog.jsonb_array_length(p_document #> '{registration,fields}') > v_max_fields THEN
    RETURN false;
  END IF;

  IF pg_catalog.jsonb_typeof(p_document->'metadata') IS DISTINCT FROM 'object'
     OR NOT public.jsonb_within_template_limits(p_document->'metadata', 64, 50000)
     OR NOT public.jsonb_within_template_limits(p_document, 64, 50000) THEN
    RETURN false;
  END IF;

  IF pg_catalog.jsonb_typeof(p_document->'sections') IS DISTINCT FROM 'array'
     OR pg_catalog.jsonb_typeof(p_validation_schema->'sections') IS DISTINCT FROM 'array' THEN
    RETURN false;
  END IF;

  -- URL-like keys are checked throughout the complete document, not just
  -- schema-declared fields, matching validateSafeUrlFields().
  WITH RECURSIVE nodes(value, node_key, depth) AS (
    SELECT p_document, NULL::text, 0
    UNION ALL
    SELECT child.value, child.node_key, nodes.depth + 1
    FROM nodes
    CROSS JOIN LATERAL (
      SELECT NULL::text AS node_key, array_item.value
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(nodes.value) = 'array'
          THEN nodes.value ELSE '[]'::jsonb END
      ) AS array_item(value)
      UNION ALL
      SELECT object_item.key AS node_key, object_item.value
      FROM pg_catalog.jsonb_each(
        CASE WHEN pg_catalog.jsonb_typeof(nodes.value) = 'object'
          THEN nodes.value ELSE '{}'::jsonb END
      ) AS object_item(key, value)
    ) AS child
  )
  SELECT EXISTS (
    SELECT 1 FROM nodes
    WHERE node_key ~* '(url|href|website)$'
      AND pg_catalog.jsonb_typeof(value) = 'string'
      AND NOT public.is_safe_customer_url(value #>> '{}')
  ) INTO v_bad_url;
  IF v_bad_url THEN RETURN false; END IF;

  FOR v_section IN
    SELECT item.value FROM pg_catalog.jsonb_array_elements(p_document->'sections') AS item(value)
  LOOP
    IF pg_catalog.jsonb_typeof(v_section) <> 'object' THEN RETURN false; END IF;
    IF EXISTS (
      SELECT 1 FROM pg_catalog.jsonb_object_keys(v_section) AS k(key)
      WHERE k.key NOT IN ('id', 'type', 'enabled', 'props')
    ) THEN RETURN false; END IF;

    v_id := v_section->>'id';
    IF pg_catalog.jsonb_typeof(v_section->'id') IS DISTINCT FROM 'string'
       OR v_id !~ '^[A-Za-z0-9_-]{1,80}$'
       OR pg_catalog.jsonb_typeof(v_section->'type') IS DISTINCT FROM 'string'
       OR pg_catalog.jsonb_typeof(v_section->'enabled') IS DISTINCT FROM 'boolean' THEN
      RETURN false;
    END IF;

    v_type := v_section->>'type';
    SELECT definition.value INTO v_section_schema
    FROM pg_catalog.jsonb_array_elements(p_validation_schema->'sections') AS definition(value)
    WHERE definition.value->>'type' = v_type
    LIMIT 1;
    IF v_section_schema IS NULL THEN RETURN false; END IF;
    IF NOT public.jsonb_matches_template_schema(
      v_section->'props',
      v_section_schema->'propsSchema'
    ) THEN RETURN false; END IF;
  END LOOP;

  SELECT pg_catalog.count(*), pg_catalog.count(DISTINCT item.value->>'id')
  INTO v_total, v_distinct
  FROM pg_catalog.jsonb_array_elements(p_document->'sections') AS item(value);
  IF v_total <> v_distinct THEN RETURN false; END IF;

  FOR v_definition IN
    SELECT item.value FROM pg_catalog.jsonb_array_elements(p_validation_schema->'sections') AS item(value)
  LOOP
    v_type := v_definition->>'type';
    SELECT pg_catalog.count(*) INTO v_count
    FROM pg_catalog.jsonb_array_elements(p_document->'sections') AS item(value)
    WHERE item.value->>'type' = v_type;

    IF COALESCE((v_definition->>'required')::boolean, false) AND v_count = 0 THEN
      RETURN false;
    END IF;
    IF COALESCE((v_definition->>'singleton')::boolean, false) AND v_count > 1 THEN
      RETURN false;
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.utf16_code_units(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.jsonb_number_is_js_finite(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.jsonb_numbers_are_js_finite(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.jsonb_within_template_limits(jsonb, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.jsonb_matches_template_schema(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_template_document(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- A template may only become published when its exact immutable schema exists
-- and its starter document validates against that schema.
CREATE OR REPLACE FUNCTION public.require_published_template_schema()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_schema jsonb;
BEGIN
  IF NEW.publication_status = 'published' THEN
    SELECT registry.validation_schema INTO v_schema
    FROM public.site_template_schema_registry AS registry
    WHERE registry.template_id = NEW.template_id
      AND registry.template_version = NEW.template_version
      AND registry.content_schema_version = NEW.content_schema_version;

    IF v_schema IS NULL
       OR NOT public.validate_template_document(NEW.default_document, v_schema) THEN
      RAISE EXCEPTION 'Published template requires a registered schema and a valid starter document'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.require_published_template_schema() FROM PUBLIC, anon, authenticated;

-- Fail closed if a deployment already has a published template but no exact
-- immutable schema/starter-document pair. The current clean-slate registry is empty.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.site_template_registry AS template
    LEFT JOIN public.site_template_schema_registry AS schema_row
      ON schema_row.template_id = template.template_id
     AND schema_row.template_version = template.template_version
     AND schema_row.content_schema_version = template.content_schema_version
    WHERE template.publication_status = 'published'
      AND (
        schema_row.validation_schema IS NULL
        OR NOT public.validate_template_document(template.default_document, schema_row.validation_schema)
      )
  ) THEN
    RAISE EXCEPTION 'Existing published templates require exact immutable validation schemas before this migration can proceed';
  END IF;
END;
$$;

CREATE TRIGGER site_template_registry_require_schema
  BEFORE INSERT OR UPDATE OF template_id, publication_status, template_version, content_schema_version, default_document
  ON public.site_template_registry
  FOR EACH ROW EXECUTE FUNCTION public.require_published_template_schema();

-- Direct authenticated RPC calls are validated against the immutable schema
-- for the site's exact template package and document schema version.
CREATE OR REPLACE FUNCTION public.save_site_draft(
  p_site_id uuid,
  p_expected_revision bigint,
  p_draft_content jsonb,
  p_content_schema_version integer
)
RETURNS TABLE (
  id uuid,
  revision bigint,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_validation_schema jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_expected_revision IS NULL OR p_expected_revision < 0
     OR p_content_schema_version IS NULL OR p_content_schema_version < 1
     OR pg_catalog.jsonb_typeof(p_draft_content) IS DISTINCT FROM 'object'
     OR pg_catalog.octet_length(p_draft_content::text) > 1000000 THEN
    RAISE EXCEPTION 'Invalid draft save parameters' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites AS s
  WHERE s.id = p_site_id AND s.user_id = v_user_id;
  IF NOT FOUND THEN RETURN; END IF;

  IF v_site.revision <> p_expected_revision
     OR v_site.content_schema_version <> p_content_schema_version THEN
    RETURN;
  END IF;

  SELECT registry.validation_schema INTO v_validation_schema
  FROM public.site_template_schema_registry AS registry
  WHERE registry.template_id = v_site.template_id
    AND registry.template_version = v_site.template_version
    AND registry.content_schema_version = v_site.content_schema_version;

  IF v_validation_schema IS NULL THEN
    RAISE EXCEPTION 'No immutable validation schema is registered for this template version'
      USING ERRCODE = '23514';
  END IF;

  IF NOT public.validate_template_document(p_draft_content, v_validation_schema) THEN
    RAISE EXCEPTION 'Draft does not match its registered template schema'
      USING ERRCODE = '23514';
  END IF;

  RETURN QUERY
    UPDATE public.sites AS s
    SET draft_content = p_draft_content,
        revision = s.revision + 1
    WHERE s.id = p_site_id
      AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
      AND s.template_id = v_site.template_id
      AND s.template_version = v_site.template_version
      AND s.content_schema_version = p_content_schema_version
    RETURNING s.id, s.revision, s.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;
