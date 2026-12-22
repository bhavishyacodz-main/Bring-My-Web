-- RentAnything remains available in the codebase for future activation,
-- but is intentionally not part of the initial customer launch.
-- Keep existing drafts and data; only prevent new customer catalogue access
-- and publication through the authoritative template registry.
UPDATE public.site_template_registry
SET publication_status = 'unpublished'
WHERE template_id = 'tpl_rentanything_auto_v1'
  AND publication_status <> 'unpublished';
