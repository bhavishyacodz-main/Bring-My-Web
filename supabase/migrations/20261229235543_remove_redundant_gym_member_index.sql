-- The replacement B-tree also supports member-only lookups through its first key.
-- Abort on schema drift or a busy table. No row or constraint changes.
SET LOCAL lock_timeout = '2s';
DO $cleanup$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i
    WHERE i.indrelid = 'public.gym_communication_logs'::regclass
      AND i.indexrelid = to_regclass('public.gym_communication_logs_member_tenant_fk_idx')
      AND i.indisvalid AND i.indisready AND i.indislive
      AND pg_catalog.pg_get_indexdef(i.indexrelid) =
        'CREATE INDEX gym_communication_logs_member_tenant_fk_idx ON public.gym_communication_logs USING btree (member_id, site_id, owner_id)'
  ) THEN
    RAISE EXCEPTION 'Missing usable member-leading tenant index';
  END IF;
  IF pg_catalog.pg_get_indexdef(to_regclass('public.gym_communication_logs_member_id_fk_idx')) =
    'CREATE INDEX gym_communication_logs_member_id_fk_idx ON public.gym_communication_logs USING btree (member_id)' THEN
    DROP INDEX public.gym_communication_logs_member_id_fk_idx;
  END IF;
END;
$cleanup$;
-- To revert, recreate the member-only index from migration 20261225150000.
