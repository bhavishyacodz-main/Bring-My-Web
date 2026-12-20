-- Bound JSON traversal work before accepting schema and starter documents.
-- The previous recursive CTE counted all nodes only after expanding the full tree.
-- This breadth-first loop expands at most the remaining node budget plus one
-- sentinel child, so oversized input is rejected without traversing its remainder.
CREATE OR REPLACE FUNCTION public.jsonb_tree_contract_is_valid(
  p_value jsonb,
  p_max_depth integer,
  p_max_nodes integer,
  p_check_finite boolean
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  v_frontier jsonb[] := ARRAY[p_value]::jsonb[];
  v_next_frontier jsonb[];
  v_depth integer := 0;
  v_total_nodes integer := 1;
  v_remaining_nodes integer;
  v_child_count integer;
  v_invalid_number boolean;
BEGIN
  IF p_value IS NULL
     OR p_max_depth IS NULL OR p_max_depth NOT BETWEEN 0 AND 64
     OR p_max_nodes IS NULL OR p_max_nodes NOT BETWEEN 1 AND 50000
     OR p_check_finite IS NULL THEN
    RETURN false;
  END IF;

  LOOP
    IF p_check_finite THEN
      SELECT EXISTS (
        SELECT 1
        FROM pg_catalog.unnest(v_frontier) AS current_node(value)
        WHERE pg_catalog.jsonb_typeof(current_node.value) = 'number'
          AND NOT public.jsonb_number_is_js_finite(current_node.value)
      ) INTO v_invalid_number;

      IF v_invalid_number THEN
        RETURN false;
      END IF;
    END IF;

    v_remaining_nodes := p_max_nodes - v_total_nodes;

    SELECT
      COALESCE(pg_catalog.array_agg(bounded_children.value), ARRAY[]::jsonb[]),
      pg_catalog.count(*)::integer
    INTO v_next_frontier, v_child_count
    FROM (
      SELECT child.value
      FROM pg_catalog.unnest(v_frontier) AS parent(value)
      CROSS JOIN LATERAL (
        SELECT array_item.value
        FROM pg_catalog.jsonb_array_elements(
          CASE WHEN pg_catalog.jsonb_typeof(parent.value) = 'array'
            THEN parent.value ELSE '[]'::jsonb END
        ) AS array_item(value)
        UNION ALL
        SELECT object_item.value
        FROM pg_catalog.jsonb_each(
          CASE WHEN pg_catalog.jsonb_typeof(parent.value) = 'object'
            THEN parent.value ELSE '{}'::jsonb END
        ) AS object_item(key, value)
      ) AS child
      LIMIT (v_remaining_nodes + 1)
    ) AS bounded_children;

    IF v_child_count > v_remaining_nodes THEN
      RETURN false;
    END IF;

    IF v_child_count = 0 THEN
      RETURN true;
    END IF;

    IF v_depth >= p_max_depth THEN
      RETURN false;
    END IF;

    v_total_nodes := v_total_nodes + v_child_count;
    v_frontier := v_next_frontier;
    v_depth := v_depth + 1;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.jsonb_tree_contract_is_valid(jsonb, integer, integer, boolean)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.jsonb_numbers_are_js_finite(p_value jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT public.jsonb_tree_contract_is_valid(p_value, 64, 50000, true);
$$;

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
  SELECT public.jsonb_tree_contract_is_valid(p_value, p_max_depth, p_max_nodes, false);
$$;

-- Keep service_role privileged for ordinary CRUD, but remove bulk-truncate,
-- trigger-management, maintenance and reference privileges. TRUNCATE bypasses
-- row-level policies and row triggers, so it is not needed for customer workflows.
REVOKE ALL ON TABLE public.sites, public.profiles, public.site_template_registry
  FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.sites, public.profiles, public.site_template_registry
  TO service_role;

ALTER TABLE public.site_template_schema_registry
  ADD CONSTRAINT site_template_schema_registry_payload_size_check
  CHECK (pg_catalog.octet_length(validation_schema::text) <= 1000000)
  NOT VALID;

ALTER TABLE public.site_template_schema_registry
  VALIDATE CONSTRAINT site_template_schema_registry_payload_size_check;

ALTER TABLE public.site_template_registry
  ADD CONSTRAINT site_template_registry_default_document_size_check
  CHECK (pg_catalog.octet_length(default_document::text) <= 1000000)
  NOT VALID;

ALTER TABLE public.site_template_registry
  VALIDATE CONSTRAINT site_template_registry_default_document_size_check;

-- Check published starter-document size before the validation trigger walks it.
-- The table CHECK remains the durable constraint for published and unpublished rows.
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
    IF pg_catalog.octet_length(NEW.default_document::text) > 1000000 THEN
      RAISE EXCEPTION 'Published template starter document exceeds the 1 MB registry limit'
        USING ERRCODE = '23514';
    END IF;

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

REVOKE ALL ON FUNCTION public.require_published_template_schema()
  FROM PUBLIC, anon, authenticated, service_role;

-- Validate schemas before inserting them into the immutable registry. Without
-- this trigger, a malformed service-role insert could permanently reserve a
-- version key that cannot be corrected or deleted.
CREATE OR REPLACE FUNCTION public.validate_template_schema_registry_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF pg_catalog.octet_length(NEW.validation_schema::text) > 1000000 THEN
    RAISE EXCEPTION 'Template validation schema exceeds the 1 MB registry limit'
      USING ERRCODE = '23514';
  END IF;

  IF NOT public.jsonb_template_schema_contract_is_valid(NEW.validation_schema) THEN
    RAISE EXCEPTION 'Template validation schema violates the supported contract'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_template_schema_registry_insert()
  FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.site_template_schema_registry AS schema_row
    WHERE NOT public.jsonb_template_schema_contract_is_valid(schema_row.validation_schema)
  ) THEN
    RAISE EXCEPTION 'Existing template validation schemas must satisfy the supported contract';
  END IF;
END;
$$;

CREATE TRIGGER site_template_schema_registry_validate_insert
  BEFORE INSERT ON public.site_template_schema_registry
  FOR EACH ROW EXECUTE FUNCTION public.validate_template_schema_registry_insert();

