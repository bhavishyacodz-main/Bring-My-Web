-- Version 1.1 template schema releases align collection limits with Version 1.0 plans.
-- Existing customer sites remain pinned to their original immutable schema version.

WITH source AS (
  SELECT template_id, validation_schema
  FROM public.site_template_schema_registry
  WHERE (template_id='tpl_biostudio_v1' AND template_version='1.0.0' AND content_schema_version=1)
     OR (template_id='tpl_skillbridge_education_v1' AND template_version='1.0.0' AND content_schema_version=1)
),
transformed AS (
  SELECT source.template_id,
    pg_catalog.jsonb_set(
      source.validation_schema,
      '{sections}',
      (
        SELECT pg_catalog.jsonb_agg(
          CASE
            WHEN source.template_id='tpl_biostudio_v1'
              AND section.value->>'type'='services'
              THEN pg_catalog.jsonb_set(
                pg_catalog.jsonb_set(section.value,'{propsSchema,properties,items,maxItems}','50'::jsonb,true),
                '{propsSchema,properties,items,items,properties,title,maxLength}','120'::jsonb,true
              )
            WHEN source.template_id='tpl_biostudio_v1'
              AND section.value->>'type'='products'
              THEN pg_catalog.jsonb_set(section.value,'{propsSchema,properties,items,maxItems}','50'::jsonb,true)
            WHEN source.template_id='tpl_skillbridge_education_v1'
              AND section.value->>'type'='services'
              THEN pg_catalog.jsonb_set(section.value,'{propsSchema,properties,items,maxItems}','30'::jsonb,true)
            WHEN source.template_id='tpl_skillbridge_education_v1'
              AND section.value->>'type'='portfolio'
              THEN pg_catalog.jsonb_set(section.value,'{propsSchema,properties,items,maxItems}','20'::jsonb,true)
            ELSE section.value
          END ORDER BY section.ordinality
        )
        FROM pg_catalog.jsonb_array_elements(source.validation_schema->'sections')
          WITH ORDINALITY AS section(value,ordinality)
      )
    ) AS validation_schema
  FROM source
)
INSERT INTO public.site_template_schema_registry (
  template_id,template_version,content_schema_version,validation_schema
)
SELECT template_id,'1.1.0',2,validation_schema
FROM transformed;

UPDATE public.site_template_registry
SET template_version='1.1.0',content_schema_version=2
WHERE template_id IN ('tpl_biostudio_v1','tpl_skillbridge_education_v1')
  AND template_version='1.0.0' AND content_schema_version=1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.site_template_schema_registry r,
      LATERAL pg_catalog.jsonb_array_elements(r.validation_schema->'sections') s
    WHERE r.template_id='tpl_biostudio_v1' AND r.template_version='1.1.0'
      AND r.content_schema_version=2 AND s.value->>'type'='products'
      AND (s.value #>> '{propsSchema,properties,items,maxItems}')::integer=50
  ) THEN RAISE EXCEPTION 'BioStudio product limit schema registration failed'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.site_template_schema_registry r,
      LATERAL pg_catalog.jsonb_array_elements(r.validation_schema->'sections') s
    WHERE r.template_id='tpl_skillbridge_education_v1' AND r.template_version='1.1.0'
      AND r.content_schema_version=2 AND s.value->>'type'='services'
      AND (s.value #>> '{propsSchema,properties,items,maxItems}')::integer=30
  ) THEN RAISE EXCEPTION 'SkillBridge course limit schema registration failed'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.site_template_schema_registry r,
      LATERAL pg_catalog.jsonb_array_elements(r.validation_schema->'sections') s
    WHERE r.template_id='tpl_skillbridge_education_v1' AND r.template_version='1.1.0'
      AND r.content_schema_version=2 AND s.value->>'type'='portfolio'
      AND (s.value #>> '{propsSchema,properties,items,maxItems}')::integer=20
  ) THEN RAISE EXCEPTION 'SkillBridge faculty limit schema registration failed'; END IF;
END;
$$;
