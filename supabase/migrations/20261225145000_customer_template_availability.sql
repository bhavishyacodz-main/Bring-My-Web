-- Expose only published catalogue version metadata to signed-in customers.
-- Starter documents and all mutations remain private. No privileged RPC is needed.
BEGIN;
GRANT SELECT (template_id, template_version, content_schema_version, publication_status)
  ON public.site_template_registry TO authenticated;
CREATE POLICY site_template_registry_read_published_metadata
  ON public.site_template_registry FOR SELECT TO authenticated
  USING (publication_status = 'published' AND (SELECT auth.uid()) IS NOT NULL);
COMMENT ON TABLE public.site_template_registry IS
  'Authoritative template registry. Signed-in customers may read published identity/version metadata only. Starter documents and all writes remain privileged.';
COMMIT;
